# CampusConnect API

Flask API backed by Supabase. The API currently exposes event, registration, and user endpoints and allows cross-origin browser requests.

## React frontend

The responsive React app is in `frontend/` and follows the supplied CampusConnect Stitch screens. The role selector switches directly between Student, Organizer, and Admin dashboards. No login, sign-up, password, token, or profile picker is used. Each browser gets a stable anonymous Student/Organizer profile row only when that browser has no matching profile; the UUID is stored locally and has no password or auth session.

1. Start the Flask API using the backend setup below.
2. In `frontend`, copy `.env.example` to `.env` and set `VITE_API_URL` if the API is not at `http://localhost:5000`.
3. Run `npm install` and `npm run dev` in `frontend`.
4. Apply `backend/registration_rpc.sql` and `backend/event_images_migration.sql` in the Supabase SQL Editor. The image migration adds nullable `category` and `image_url` event columns plus a public 5 MB image bucket and anonymous demo upload policy. The registration migration adds anonymous workspace profile provisioning, a unique student/event constraint, transaction-safe registration and cancellation RPCs, a capacity guard, and atomic event deletion.

Without authentication, the browser UUID is not proof of identity and can be cleared or copied. It supports stable per-browser registration and duplicate checks, but it does not securely verify a real student.

## Local setup

1. Create a Python virtual environment in `backend` and activate it.
2. Install the dependencies with `pip install -r requirements.txt` from `backend`.
3. Copy `backend/.env.example` to `backend/.env` and set the Supabase project URL and publishable key.
4. Start the service from `backend` with `python app.py`.

The local server listens on `http://localhost:5000` by default. The root route (`/`) returns a small API status response.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | API status and route groups |
| GET | `/events` | List events |
| POST | `/events` | Create an event (`title`; organizer defaults to the first existing organizer; optional event details) |
| GET | `/events/<event_id>` | Get an event |
| PUT | `/events/<event_id>` | Update title, description, date, time, location, capacity, or status |
| DELETE | `/events/<event_id>` | Delete an event |
| GET | `/registrations` | List registrations |
| POST | `/registrations` | Register for an event (`event_id`; student defaults to first existing student) |
| DELETE | `/registrations?event_id=<id>&user_id=<id>` | Cancel only the matching student/event registration (both UUIDs are required) |
| GET | `/events/<event_id>/participants.xlsx` | Download the event's current registration list as Excel |
| GET | `/events/<event_id>/participants.pdf` | Download the event's current registration report as PDF |
| POST | `/events/<event_id>/image` | Validate and upload a JPG, PNG, or WEBP event image (max 5 MB) |
| DELETE | `/events/<event_id>/image` | Clear the event's displayed image reference |
| GET | `/users` | List available user fields |
| POST | `/users/workspace-profile` | Ensure an anonymous student/organizer profile exists for a browser UUID |

Registration creation calls the `register_for_event` SQL function, cancellation calls `cancel_registration`, and event deletion calls `delete_event_with_registrations`.
Participant exports read current Supabase registrations. Attendance is not implemented yet, so these reports explicitly show `Not tracked`; they do not infer attendance. Excel generation uses `openpyxl`, included in `backend/requirements.txt`.
Event images are stored in the public Supabase Storage bucket `event-images`; the browser only talks to Flask, and Flask uses the existing publishable key. New uploads get unique object names, so replacing or clearing an image does not delete the old public object. This no-auth demo policy permits anonymous uploads under `events/`; public deployment needs authenticated ownership rules and storage cleanup.

Run the mocked API workflow checks from `backend` with `python -m unittest test_app -v`.

Send JSON request bodies with `Content-Type: application/json` for POST and PUT requests.

## Render deployment

The root `render.yaml` defines a Python web service with `backend` as its root directory. Connect this repository to Render as a Blueprint and provide these environment variables when prompted:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

The API has no application-level authentication or authorization. Its Supabase publishable key is not a database bypass key; Supabase table permissions and row-level security still apply. Configure the policies and grants needed for the endpoint operations in the Supabase project.

The API currently sets `Access-Control-Allow-Origin: *`, so browsers may call it from any origin. This also makes the public write endpoints callable from any origin.

## Vercel frontend deployment

The React/Vite frontend is configured in `frontend/vercel.json` for `npm ci`, `npm run build`, output directory `dist`, and SPA fallback routing. In Vercel, import this repository and set **Root Directory** to `frontend`.

Set this Vercel environment variable for Production (and Preview if needed):

| Name | Value |
| --- | --- |
| `VITE_API_URL` | The exact HTTPS origin shown for the deployed Render service, for example `https://<your-render-service>.onrender.com` |

Use the service origin only: do not append `/api` or a trailing slash, because Flask routes are at `/events`, `/registrations`, and `/users`. Redeploy after setting or changing the variable; Vite embeds it at build time. Local development continues to use `http://localhost:5000` when `VITE_API_URL` is unset. Production requests reject non-HTTPS remote API URLs.

The current Flask CORS handler allows `Content-Type` and `Accept`, the methods used by the frontend, and `OPTIONS` preflight. It allows all origins and does not send cookies or authorization credentials. The app currently has no authentication, so the role switcher is not an authorization boundary. Restrict CORS and add real authorization before public production use.

After deployment, verify the Render service root returns its API status JSON, then open the Vercel site and check the browser Network panel for successful `GET /events`, `GET /registrations`, and `GET /users`. Test event creation/update/deletion, registration/cancellation, and capacity errors from the deployed site.
