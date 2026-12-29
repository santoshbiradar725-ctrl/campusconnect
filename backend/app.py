import os
from flask import Flask, request, jsonify
from supabase import create_client, Client
from postgrest import APIError
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)


@app.after_request
def add_cors_headers(response):
    """Allow browser clients from any origin to call this API."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Accept"
    response.headers["Access-Control-Max-Age"] = "86400"
    return response

# Supabase connection
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY missing in .env file")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)


# Common error response
def handle_error(error):
    return jsonify({"error": str(error)}), 400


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
        data = request.get_json(silent=True) or {}

        title = data.get("title")
        organizer_id = data.get("organizer_id")

        if not title or not organizer_id:
            return jsonify({
                "error": "title and organizer_id are required"
            }), 400

        payload = {
            "title": title,
            "organizer_id": organizer_id
        }

        if "capacity" in data:
            payload["capacity"] = data["capacity"]

        if "status" in data:
            payload["status"] = data["status"]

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
        data = request.get_json(silent=True) or {}

        allowed_fields = ["title", "capacity", "status"]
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


# DELETE event
@app.route("/events/<event_id>", methods=["DELETE"])
def delete_event(event_id):
    try:
        response = (
            supabase.table("events")
            .delete()
            .eq("id", event_id)
            .execute()
        )

        if not response.data:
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
        response = (
            supabase.table("registrations")
            .select("*")
            .execute()
        )

        return jsonify(response.data), 200

    except APIError as error:
        return handle_error(error)


# REGISTER user for an event
@app.route("/registrations", methods=["POST"])
def create_registration():
    try:
        data = request.get_json(silent=True) or {}

        user_id = data.get("user_id")
        event_id = data.get("event_id")

        if not user_id or not event_id:
            return jsonify({
                "error": "user_id and event_id are required"
            }), 400

        payload = {
            "user_id": user_id,
            "event_id": event_id
        }

        response = (
            supabase.table("registrations")
            .insert(payload)
            .execute()
        )

        return jsonify({
            "message": "Registration successful",
            "registration": response.data
        }), 201

    except APIError as error:
        return handle_error(error)


# --------------------------------------------------
# USERS API
# --------------------------------------------------

# GET users
@app.route("/users", methods=["GET"])
def get_users():
    try:
        response = (
            supabase.table("users")
            .select("id, email, role")
            .execute()
        )

        return jsonify(response.data), 200

    except APIError as error:
        return handle_error(error)


# --------------------------------------------------

if __name__ == "__main__":
    app.run(debug=True)
