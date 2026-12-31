import os
from uuid import UUID, uuid4
from io import BytesIO
from datetime import date, datetime, time, timezone
from urllib.parse import urlparse
from flask import Flask, request, jsonify
from flask import send_file
from werkzeug.exceptions import HTTPException
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from supabase import create_client, Client, ClientOptions
from postgrest import APIError
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024 + 256 * 1024


@app.after_request
def add_cors_headers(response):
    """Allow browser clients from any origin to call this API."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Accept"
    response.headers["Access-Control-Max-Age"] = "86400"
    return response


@app.errorhandler(HTTPException)
def handle_http_exception(error):
    return jsonify({"error": error.description or "The request could not be completed."}), error.code

# Supabase connection
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY missing in .env file")
parsed_supabase_url = urlparse(SUPABASE_URL)
if parsed_supabase_url.scheme not in {"http", "https"} or not parsed_supabase_url.netloc:
    raise ValueError("SUPABASE_URL must be a valid http or https project URL")

supabase: Client = create_client(
    SUPABASE_URL,
    SUPABASE_KEY,
    options=ClientOptions(
        postgrest_client_timeout=10,
        postgrest_client_retry=False,
        storage_client_timeout=12,
    ),
)


# Common error response
def handle_error(error):
    message = str(error)
    if "PGRST202" in message:
        return jsonify({
            "error": "A required Supabase function is missing from the API schema. Apply backend/registration_rpc.sql in this Supabase project, then run NOTIFY pgrst, 'reload schema'."
        }), 503
    code = str(getattr(error, "code", "") or "")
    lowered = message.lower()
    if code == "PGRST204" or "schema cache" in lowered or "could not find the" in lowered:
        migration = "profile_migration.sql" if any(field in lowered for field in ("college_name", "avatar_url", "student_id", "department", "phone", "bio", "name")) else "event_images_migration.sql"
        return jsonify({
            "error": f"The Supabase schema is missing a CampusConnect column. Apply backend/{migration}, then reload the PostgREST schema."
        }), 500
    if code == "23505" or "duplicate key" in lowered or "unique constraint" in lowered:
        return jsonify({"error": "A matching record already exists."}), 409
    if code in {"23503", "23502", "22P02", "22007", "22008", "22023"}:
        return jsonify({"error": "One or more values are invalid or refer to a missing record."}), 400
    if code.startswith("08") or code in {"57P01", "57P02", "57P03"} or any(marker in lowered for marker in ("connecterror", "connection refused", "timed out", "network is unreachable")):
        return jsonify({"error": "Supabase is temporarily unavailable. Try again shortly."}), 503
    return jsonify({"error": "Supabase could not complete this database operation."}), 502


def valid_uuid(value):
    try:
        UUID(str(value))
        return True
    except (TypeError, ValueError, AttributeError):
        return False


def valid_iso_date(value):
    if value in (None, ""):
        return True
    try:
        date.fromisoformat(str(value))
        return True
    except (TypeError, ValueError):
        return False


def valid_iso_time(value):
    if value in (None, ""):
        return True
    try:
        time.fromisoformat(str(value))
        return True
    except (TypeError, ValueError):
        return False


def parse_json_object():
    if not request.get_data(cache=True):
        return {}
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else None


@app.errorhandler(Exception)
def handle_unexpected_error(error):
    message = f"{type(error).__name__} {error}".lower()
    log_message = "Unhandled error in %s %s (%s): %s"
    log_args = (request.method, request.path, type(error).__name__, error)
    if error.__traceback__:
        app.logger.error(log_message, *log_args, exc_info=(type(error), error, error.__traceback__))
    else:
        app.logger.error(log_message, *log_args)
    if any(marker in message for marker in ("connecterror", "winerror 10013", "connection refused", "timed out", "network is unreachable")):
        return jsonify({
            "error": "Flask could not connect to Supabase. Check the backend internet connection and SUPABASE_URL, then restart Flask."
        }), 503
    return jsonify({"error": "The backend could not complete the request. Check the Flask log for details."}), 500


def find_role_user_id(role):
    """Return an existing profile for a no-auth role workspace."""
    response = (
        supabase.table("users")
        .select("id")
        .eq("role", role)
        .limit(1)
        .execute()
    )
    return response.data[0].get("id") if response.data else None


def ensure_role_profile(profile_id, role):
    response = supabase.rpc("ensure_workspace_profile", {
        "p_profile_id": profile_id,
        "p_role": role,
    }).execute()
    return response.data[0] if isinstance(response.data, list) and response.data else response.data


PROFILE_PUBLIC_FIELDS = {
    "id", "email", "role", "name", "full_name", "student_id", "student_number",
    "department", "major", "program", "year_of_study", "college_name", "phone", "bio", "avatar_url",
}
PROFILE_EDIT_LIMITS = {
    "name": 100,
    "student_id": 50,
    "department": 100,
    "college_name": 150,
    "phone": 30,
    "bio": 500,
}


def public_profile(profile):
    return {key: value for key, value in profile.items() if key in PROFILE_PUBLIC_FIELDS}


def find_student_profile(profile_id):
    response = supabase.table("users").select("id, role").eq("id", profile_id).limit(1).execute()
    if not response.data:
        return None, (jsonify({"error": "Student profile not found"}), 404)
    profile = response.data[0]
    if str(profile.get("role", "")).lower() != "student":
        return None, (jsonify({"error": "Only student profiles can be updated here"}), 403)
    return profile, None


def inspect_image(content):
    signatures = (
        (b"\xff\xd8\xff", "image/jpeg", "jpg"),
        (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
    )
    image_type = next((item for signature, *item in signatures if content.startswith(signature)), None)
    if image_type is None and len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        image_type = ("image/webp", "webp")
    return image_type


@app.route("/")
def index():
    return jsonify({
        "message": "CampusConnect API is running",
        "available_apis": [
            "/events",
            "/registrations",
            "/users"
        ]
    })


# --------------------------------------------------
# EVENTS APIs
# --------------------------------------------------

# GET all events
@app.route("/events", methods=["GET"])
def get_events():
    try:
        response = supabase.table("events").select("*").execute()
        return jsonify(response.data), 200
    except APIError as error:
        return handle_error(error)


# CREATE new event
@app.route("/events", methods=["POST"])
def create_event():
    try:
        data = parse_json_object()
        if data is None:
            return jsonify({"error": "Request body must be a valid JSON object"}), 400

        title = data.get("title")
        if not isinstance(title, str) or not title.strip():
            return jsonify({
                "error": "A non-empty title is required"
            }), 400
        if len(title.strip()) > 140:
            return jsonify({"error": "Event titles must be 140 characters or fewer"}), 400
        if not valid_iso_date(data.get("event_date")):
            return jsonify({"error": "event_date must use YYYY-MM-DD format"}), 400
        if not valid_iso_time(data.get("event_time")):
            return jsonify({"error": "event_time must use HH:MM format"}), 400
        for field, limit in (("description", 5000), ("location", 250)):
            value = data.get(field)
            if value is not None and (not isinstance(value, str) or len(value) > limit):
                return jsonify({"error": f"{field} must be text of {limit} characters or fewer"}), 400
        if "status" in data and str(data["status"]).lower() not in {"open", "closed"}:
            return jsonify({"error": "status must be open or closed"}), 400
        if "category" in data and data["category"] is not None and (
            not isinstance(data["category"], str) or len(data["category"].strip()) > 80
        ):
            return jsonify({"error": "category must be 80 characters or fewer"}), 400
        capacity = data.get("capacity")
        if capacity is not None and (isinstance(capacity, bool) or not isinstance(capacity, int) or capacity < 1):
            return jsonify({"error": "capacity must be a positive whole number or null"}), 400
        organizer_id = data.get("organizer_id") or find_role_user_id("organizer")
        if not organizer_id:
            return jsonify({"error": "No organizer profile exists in the users table yet"}), 400
        if not valid_uuid(organizer_id):
            return jsonify({"error": "organizer_id must be a valid UUID"}), 400
        if data.get("organizer_id"):
            ensure_role_profile(organizer_id, "organizer")

        payload = {
            "title": title.strip(),
            "organizer_id": organizer_id
        }

        if "capacity" in data:
            payload["capacity"] = data["capacity"]

        for field in ("status", "description", "event_date", "event_time", "location", "category"):
            if field in data:
                payload[field] = data[field]

        response = supabase.table("events").insert(payload).execute()

        return jsonify({
            "message": "Event created successfully",
            "event": response.data
        }), 201

    except APIError as error:
        return handle_error(error)


# GET event by ID
@app.route("/events/<event_id>", methods=["GET"])
def get_event(event_id):
    try:
        if not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        response = (
            supabase.table("events")
            .select("*")
            .eq("id", event_id)
            .execute()
        )

        if not response.data:
            return jsonify({"error": "Event not found"}), 404

        return jsonify(response.data[0]), 200

    except APIError as error:
        return handle_error(error)


# UPDATE event
@app.route("/events/<event_id>", methods=["PUT"])
def update_event(event_id):
    try:
        data = parse_json_object()
        if data is None:
            return jsonify({"error": "Request body must be a valid JSON object"}), 400

        if not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        if "event_date" in data and not valid_iso_date(data["event_date"]):
            return jsonify({"error": "event_date must use YYYY-MM-DD format"}), 400
        if "event_time" in data and not valid_iso_time(data["event_time"]):
            return jsonify({"error": "event_time must use HH:MM format"}), 400
        for field, limit in (("description", 5000), ("location", 250)):
            value = data.get(field)
            if field in data and value is not None and (not isinstance(value, str) or len(value) > limit):
                return jsonify({"error": f"{field} must be text of {limit} characters or fewer"}), 400
        if "capacity" in data and data["capacity"] is not None and (
            isinstance(data["capacity"], bool) or not isinstance(data["capacity"], int) or data["capacity"] < 1
        ):
            return jsonify({"error": "capacity must be a positive whole number or null"}), 400
        if "title" in data and (not isinstance(data["title"], str) or not data["title"].strip() or len(data["title"].strip()) > 140):
            return jsonify({"error": "title must contain 1 to 140 characters"}), 400
        if "status" in data and str(data["status"]).lower() not in {"open", "closed"}:
            return jsonify({"error": "status must be open or closed"}), 400
        if "category" in data and data["category"] is not None and (
            not isinstance(data["category"], str) or len(data["category"].strip()) > 80
        ):
            return jsonify({"error": "category must be 80 characters or fewer"}), 400

        allowed_fields = ["title", "capacity", "status", "description", "event_date", "event_time", "location", "category"]
        payload = {
            key: data[key]
            for key in allowed_fields
            if key in data
        }

        if not payload:
            return jsonify({
                "error": "Provide at least one field to update"
            }), 400

        response = (
            supabase.table("events")
            .update(payload)
            .eq("id", event_id)
            .select("*")
            .execute()
        )

        if not response.data:
            return jsonify({"error": "Event not found"}), 404

        return jsonify({
            "message": "Event updated successfully",
            "event": response.data
        }), 200

    except APIError as error:
        return handle_error(error)


@app.route("/events/<event_id>/image", methods=["POST", "DELETE"])
def manage_event_image(event_id):
    try:
        if not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        if request.method == "DELETE":
            event_query = supabase.table("events").select("id").eq("id", event_id).limit(1).execute()
            if not event_query.data:
                return jsonify({"error": "Event not found"}), 404
            result = supabase.table("events").update({"image_url": None}).eq("id", event_id).select("id").execute()
            if not result.data:
                return jsonify({"error": "Event not found"}), 404
            return jsonify({"message": "Event image removed", "image_url": None}), 200

        uploaded = request.files.get("image")
        if uploaded is None or not uploaded.filename:
            return jsonify({"error": "Choose an image to upload"}), 400
        content = uploaded.stream.read(5 * 1024 * 1024 + 1)
        if not content:
            return jsonify({"error": "The selected image is empty"}), 400
        if len(content) > 5 * 1024 * 1024:
            return jsonify({"error": "Images must be 5 MB or smaller"}), 413

        signatures = (
            (b"\xff\xd8\xff", "image/jpeg", "jpg"),
            (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
        )
        image_type = next((item for signature, *item in signatures if content.startswith(signature)), None)
        if image_type is None and len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
            image_type = ("image/webp", "webp")
        if image_type is None:
            return jsonify({"error": "Choose a valid JPG, PNG, or WEBP image"}), 400
        mime_type, extension = image_type
        event_query = supabase.table("events").select("id").eq("id", event_id).limit(1).execute()
        if not event_query.data:
            return jsonify({"error": "Event not found"}), 404
        object_path = f"events/{event_id}/{uuid4().hex}.{extension}"
        try:
            bucket = supabase.storage.from_("event-images")
            bucket.upload(object_path, content, {"content-type": mime_type, "cache-control": "3600", "upsert": "false"})
            image_url = bucket.get_public_url(object_path)
        except Exception:
            app.logger.exception("Supabase Storage rejected an event image upload")
            return jsonify({"error": "Image upload failed. Check that event_images_migration.sql has been applied and Storage is available."}), 502

        result = supabase.table("events").update({"image_url": image_url}).eq("id", event_id).select("id").execute()
        if not result.data:
            return jsonify({"error": "The image uploaded, but the event could not be updated"}), 404
        return jsonify({"message": "Event image uploaded", "image_url": image_url}), 200
    except APIError as error:
        return handle_error(error)


# DELETE event
@app.route("/events/<event_id>", methods=["DELETE"])
def delete_event(event_id):
    try:
        if not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        response = supabase.rpc("delete_event_with_registrations", {
            "p_event_id": event_id
        }).execute()

        if not response.data or response.data is False:
            return jsonify({"error": "Event not found"}), 404

        return jsonify({
            "message": "Event deleted successfully"
        }), 200

    except APIError as error:
        return handle_error(error)


# --------------------------------------------------
# REGISTRATIONS APIs
# --------------------------------------------------

# GET all registrations
@app.route("/registrations", methods=["GET"])
def get_registrations():
    try:
        query = supabase.table("registrations").select("*")
        user_id = request.args.get("user_id")
        event_id = request.args.get("event_id")
        if user_id and not valid_uuid(user_id):
            return jsonify({"error": "user_id must be a valid UUID"}), 400
        if event_id and not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        if user_id:
            query = query.eq("user_id", user_id)
        if event_id:
            query = query.eq("event_id", event_id)
        response = query.execute()

        return jsonify(response.data), 200

    except APIError as error:
        return handle_error(error)


def participant_export_rows(event_id):
    event_result = supabase.table("events").select("*").eq("id", event_id).limit(1).execute()
    if not event_result.data:
        return None, None
    event = event_result.data[0]
    registration_result = supabase.table("registrations").select("*").eq("event_id", event_id).execute()
    users_result = supabase.table("users").select("*").execute()
    users = {str(user.get("id")): user for user in users_result.data or []}
    rows = []
    for registration in registration_result.data or []:
        user = users.get(str(registration.get("user_id")), {})
        name = user.get("name") or user.get("full_name")
        identifier = user.get("student_id") or user.get("student_number") or registration.get("user_id") or "Unknown"
        rows.append({
            "name": name or str(identifier),
            "identifier": str(identifier),
            "registration_id": registration.get("id") or f"{registration.get('user_id', '')}:{event_id}",
            "registered_at": registration.get("created_at") or "Not recorded",
            "attendance": "Not tracked",
        })
    return event, rows


@app.route("/events/<event_id>/participants.xlsx", methods=["GET"])
def export_participants_xlsx(event_id):
    try:
        if not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        event, rows = participant_export_rows(event_id)
        if event is None:
            return jsonify({"error": "Event not found"}), 404
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Participants"
        sheet.append(["CampusConnect participant list"])
        sheet.append(["Event", event.get("title") or "Untitled event"])
        sheet.append(["Date", event.get("event_date") or "Not set"])
        sheet.append(["Location", event.get("location") or "Not set"])
        sheet.append(["Registered", len(rows)])
        sheet.append([])
        sheet.append(["Participant", "Student identifier", "Registration reference", "Registered at", "Attendance"])
        for cell in sheet[7]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="172554")
            cell.alignment = Alignment(vertical="center")
        for row in rows:
            sheet.append([row["name"], row["identifier"], row["registration_id"], row["registered_at"], row["attendance"]])
        for column, width in {"A": 30, "B": 24, "C": 42, "D": 28, "E": 20}.items():
            sheet.column_dimensions[column].width = width
        output = BytesIO()
        workbook.save(output)
        output.seek(0)
        return send_file(output, as_attachment=True,
            download_name=f"campusconnect-{event_id}-participants.xlsx",
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    except APIError as error:
        return handle_error(error)


def pdf_escape(value):
    clean = str(value).encode("ascii", "replace").decode("ascii")
    return clean.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def participant_pdf(event, rows):
    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    content_lines = [
        "BT", "/F1 18 Tf", "50 748 Td", f"(CampusConnect participant report) Tj",
        "/F1 11 Tf", "0 -30 Td", f"(Event: {pdf_escape(event.get('title') or 'Untitled event')}) Tj",
        "0 -18 Td", f"(Date: {pdf_escape(event.get('event_date') or 'Not set')}    Location: {pdf_escape(event.get('location') or 'Not set')}) Tj",
        "0 -18 Td", f"(Registrations: {len(rows)}    Attendance: not tracked    Generated: {generated}) Tj",
        "0 -30 Td", "(PARTICIPANT                         REGISTRATION REFERENCE                 REGISTERED AT       ATTENDANCE) Tj",
    ]
    y = 0
    page_chunks = []
    for row in rows:
        if y >= 38:
            content_lines.append("ET")
            page_chunks.append("\n".join(content_lines))
            content_lines = ["BT", "/F1 10 Tf", "50 748 Td"]
            y = 0
        name = pdf_escape(row["name"])[:32]
        reference = pdf_escape(row["registration_id"])[:36]
        registered = pdf_escape(row["registered_at"])[:20]
        content_lines.extend(["0 -16 Td", f"({name:<32}  {reference:<36}  {registered:<20}  Not tracked) Tj"])
        y += 1
    content_lines.append("ET")
    page_chunks.append("\n".join(content_lines))

    objects = [b"", b"<< /Type /Catalog /Pages 2 0 R >>", b"", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    page_ids = []
    for chunk in page_chunks:
        stream = chunk.encode("ascii", "replace")
        content_id = len(objects)
        objects.append(b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream")
        page_id = len(objects)
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>".encode())
        page_ids.append(page_id)
    objects[2] = f"<< /Type /Pages /Kids [{' '.join(f'{page_id} 0 R' for page_id in page_ids)}] /Count {len(page_ids)} >>".encode()
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for object_id, body in enumerate(objects[1:], start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{object_id} 0 obj\n".encode() + body + b"\nendobj\n")
    xref_offset = len(pdf)
    pdf.extend(f"xref\n0 {len(objects)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode())
    pdf.extend(f"trailer\n<< /Size {len(objects)} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF".encode())
    return bytes(pdf)


@app.route("/events/<event_id>/participants.pdf", methods=["GET"])
def export_participants_pdf(event_id):
    try:
        if not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        event, rows = participant_export_rows(event_id)
        if event is None:
            return jsonify({"error": "Event not found"}), 404
        output = BytesIO(participant_pdf(event, rows))
        return send_file(output, as_attachment=True,
            download_name=f"campusconnect-{event_id}-participants.pdf",
            mimetype="application/pdf")
    except APIError as error:
        return handle_error(error)


# REGISTER user for an event
@app.route("/registrations", methods=["POST"])
def create_registration():
    try:
        data = parse_json_object()
        if data is None:
            return jsonify({"error": "Request body must be a valid JSON object"}), 400

        event_id = data.get("event_id")
        if not event_id:
            return jsonify({"error": "event_id is required"}), 400
        if not valid_uuid(event_id):
            return jsonify({"error": "event_id must be a valid UUID"}), 400
        user_id = data.get("user_id") or find_role_user_id("student")
        if not user_id:
            return jsonify({"error": "No student profile exists in the users table yet"}), 400
        if not valid_uuid(user_id):
            return jsonify({"error": "user_id must be a valid UUID"}), 400
        if data.get("user_id"):
            ensure_role_profile(user_id, "student")

        # The database function locks the event row, checks status/capacity,
        # and inserts in one transaction. See backend/registration_rpc.sql.
        response = supabase.rpc("register_for_event", {
            "p_user_id": user_id,
            "p_event_id": event_id
        }).execute()

        return jsonify({
            "message": "Registration successful",
            "registration": response.data
        }), 201

    except APIError as error:
        return handle_error(error)


# DEREGISTER user from an event
@app.route("/registrations", methods=["DELETE"])
def delete_registration():
    try:
        event_id = request.args.get("event_id")
        user_id = request.args.get("user_id")
        if not event_id or not user_id:
            return jsonify({"error": "user_id and event_id are required to cancel a registration"}), 400
        if not valid_uuid(user_id) or not valid_uuid(event_id):
            return jsonify({"error": "user_id and event_id must be valid UUIDs"}), 400

        ensure_role_profile(user_id, "student")

        response = supabase.rpc("cancel_registration", {
            "p_user_id": user_id,
            "p_event_id": event_id,
        }).execute()
        if response.data is not True:
            return jsonify({
                "error": "No registration was found for this student and event. It may already have been cancelled."
            }), 404
        return jsonify({"message": "Registration cancelled successfully"}), 200
    except APIError as error:
        return handle_error(error)


# --------------------------------------------------
# USERS API
# --------------------------------------------------

@app.route("/users/workspace-profile", methods=["POST"])
def ensure_workspace_profile():
    try:
        data = parse_json_object()
        if data is None:
            return jsonify({"error": "Request body must be a valid JSON object"}), 400
        profile_id = data.get("profile_id")
        role = str(data.get("role", "")).strip().lower()
        if not profile_id:
            return jsonify({"error": "profile_id is required"}), 400
        if not valid_uuid(profile_id):
            return jsonify({"error": "profile_id must be a valid UUID"}), 400
        if role not in ("student", "organizer"):
            return jsonify({"error": "role must be student or organizer"}), 400

        profile = ensure_role_profile(profile_id, role)
        if not profile:
            return jsonify({"error": "Could not create the workspace profile"}), 500
        return jsonify(public_profile(profile)), 200
    except APIError as error:
        return handle_error(error)

# GET users
@app.route("/users", methods=["GET"])
def get_users():
    try:
        response = (
            supabase.table("users")
            .select("*")
            .execute()
        )
        # Keep the existing ID/role/email contract and expose only profile
        # fields used by the organizer roster, never credential columns.
        users = [public_profile(user) for user in response.data]
        return jsonify(users), 200

    except APIError as error:
        return handle_error(error)


@app.route("/users/workspace-profile/<profile_id>", methods=["PUT"])
def update_workspace_profile(profile_id):
    try:
        if not valid_uuid(profile_id):
            return jsonify({"error": "profile_id must be a valid UUID"}), 400
        data = parse_json_object()
        if data is None:
            return jsonify({"error": "Request body must be a valid JSON object"}), 400
        allowed = set(PROFILE_EDIT_LIMITS)
        if not data or set(data) - allowed:
            return jsonify({"error": "Provide editable profile fields only: name, student_id, department, college_name, phone, bio"}), 400
        payload = {}
        for field, limit in PROFILE_EDIT_LIMITS.items():
            if field not in data:
                continue
            value = data[field]
            if value is None:
                value = ""
            if not isinstance(value, str) or len(value.strip()) > limit:
                return jsonify({"error": f"{field} must be text of {limit} characters or fewer"}), 400
            payload[field] = value.strip() or None
        if "name" in payload and not payload["name"]:
            return jsonify({"error": "Full name is required"}), 400
        _, failure = find_student_profile(profile_id)
        if failure:
            return failure
        response = supabase.table("users").update(payload).eq("id", profile_id).eq("role", "student").select("*").execute()
        if not response.data:
            return jsonify({"error": "Student profile not found"}), 404
        return jsonify({"message": "Profile updated", "profile": public_profile(response.data[0])}), 200
    except APIError as error:
        return handle_error(error)


@app.route("/users/workspace-profile/<profile_id>/avatar", methods=["POST", "DELETE"])
def manage_profile_avatar(profile_id):
    try:
        if not valid_uuid(profile_id):
            return jsonify({"error": "profile_id must be a valid UUID"}), 400
        _, failure = find_student_profile(profile_id)
        if failure:
            return failure
        if request.method == "DELETE":
            response = supabase.table("users").update({"avatar_url": None}).eq("id", profile_id).eq("role", "student").select("*").execute()
            if not response.data:
                return jsonify({"error": "Student profile not found"}), 404
            return jsonify({"message": "Profile picture removed", "profile": public_profile(response.data[0])}), 200

        uploaded = request.files.get("image")
        if uploaded is None or not uploaded.filename:
            return jsonify({"error": "Choose an image to upload"}), 400
        content = uploaded.stream.read(5 * 1024 * 1024 + 1)
        if not content:
            return jsonify({"error": "The selected image is empty"}), 400
        if len(content) > 5 * 1024 * 1024:
            return jsonify({"error": "Images must be 5 MB or smaller"}), 413
        image_type = inspect_image(content)
        if image_type is None:
            return jsonify({"error": "Choose a valid JPG, PNG, or WEBP image"}), 400
        mime_type, extension = image_type
        object_path = f"profiles/{profile_id}/{uuid4().hex}.{extension}"
        try:
            bucket = supabase.storage.from_("profile-images")
            bucket.upload(object_path, content, {"content-type": mime_type, "cache-control": "3600", "upsert": "false"})
            avatar_url = bucket.get_public_url(object_path)
        except Exception:
            app.logger.exception("Supabase Storage rejected a profile image upload")
            return jsonify({"error": "Profile picture upload failed. Apply backend/profile_migration.sql and check Supabase Storage."}), 502
        response = supabase.table("users").update({"avatar_url": avatar_url}).eq("id", profile_id).eq("role", "student").select("*").execute()
        if not response.data:
            return jsonify({"error": "The picture uploaded, but the student profile could not be updated"}), 404
        return jsonify({"message": "Profile picture updated", "profile": public_profile(response.data[0])}), 200
    except APIError as error:
        return handle_error(error)


# --------------------------------------------------

if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG", "0") == "1", use_reloader=False)
