# CampusConnect API

Flask API backed by Supabase. The API currently exposes event, registration, and user endpoints and allows cross-origin browser requests.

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
| POST | `/events` | Create an event (`title`, `organizer_id`; optional `capacity`, `status`) |
| GET | `/events/<event_id>` | Get an event |
| PUT | `/events/<event_id>` | Update `title`, `capacity`, or `status` |
| DELETE | `/events/<event_id>` | Delete an event |
| GET | `/registrations` | List registrations |
| POST | `/registrations` | Register for an event (`user_id`, `event_id`) |
| GET | `/users` | List user `id`, `email`, and `role` fields |

Send JSON request bodies with `Content-Type: application/json` for POST and PUT requests.

## Render deployment

The root `render.yaml` defines a Python web service with `backend` as its root directory. Connect this repository to Render as a Blueprint and provide these environment variables when prompted:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

The API has no application-level authentication or authorization. Its Supabase publishable key is not a database bypass key; Supabase table permissions and row-level security still apply. Configure the policies and grants needed for the endpoint operations in the Supabase project.

The API currently sets `Access-Control-Allow-Origin: *`, so browsers may call it from any origin. This also makes the public write endpoints callable from any origin.
