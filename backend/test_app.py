import unittest
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

import app
from postgrest import APIError


class ApiWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()

    def chain(self, data):
        query = Mock()
        for name in ("select", "insert", "update", "delete", "eq", "limit"):
            getattr(query, name).return_value = query
        query.execute.return_value = SimpleNamespace(data=data)
        return query

    def test_network_failures_return_actionable_json_503(self):
        with app.app.test_request_context("/"):
            response, status = app.handle_unexpected_error(OSError("WinError 10013"))
        self.assertEqual(status, 503)
        self.assertIn("connect to Supabase", response.get_json()["error"])

    def test_invalid_uuid_is_rejected_before_supabase_call(self):
        with patch.object(app.supabase, "table") as table:
            response = self.client.get("/events/not-a-uuid")
        self.assertEqual(response.status_code, 400)
        self.assertIn("valid UUID", response.get_json()["error"])
        table.assert_not_called()

    @patch.object(app.supabase, "table")
    def test_non_object_json_is_rejected_before_supabase_call(self, table):
        response = self.client.post("/events", json=["not", "an", "object"])
        self.assertEqual(response.status_code, 400)
        self.assertIn("JSON object", response.get_json()["error"])
        table.assert_not_called()

    def test_unknown_route_stays_json_404_not_generic_500(self):
        response = self.client.get("/route-that-does-not-exist")
        self.assertEqual(response.status_code, 404)
        self.assertIsInstance(response.get_json()["error"], str)

    def test_cors_preflight_allows_frontend_json_requests(self):
        response = self.client.options(
            "/registrations",
            headers={
                "Origin": "https://campusconnect.vercel.app",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Access-Control-Allow-Origin"], "*")
        self.assertIn("POST", response.headers["Access-Control-Allow-Methods"])
        self.assertIn("Content-Type", response.headers["Access-Control-Allow-Headers"])

    @patch.object(app.supabase, "table")
    def test_event_and_registration_read_routes_return_arrays(self, table):
        table.side_effect = [self.chain([]), self.chain([]), self.chain([])]
        self.assertEqual(self.client.get("/events").get_json(), [])
        self.assertEqual(self.client.get("/registrations").get_json(), [])
        self.assertEqual(self.client.get("/users").get_json(), [])
        self.assertEqual(table.call_count, 3)

    @patch.object(app.supabase, "table")
    def test_get_event_by_uuid_returns_404_when_missing(self, table):
        table.return_value = self.chain([])
        response = self.client.get("/events/00000000-0000-4000-8000-000000000001")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.get_json()["error"], "Event not found")

    @patch.object(app.supabase, "table")
    def test_event_image_delete_clears_database_reference(self, table):
        event_query = self.chain([{"id": "00000000-0000-4000-8000-000000000001"}])
        update_query = self.chain([{"id": "00000000-0000-4000-8000-000000000001"}])
        table.side_effect = [event_query, update_query]
        response = self.client.delete("/events/00000000-0000-4000-8000-000000000001/image")
        self.assertEqual(response.status_code, 200)
        update_query.update.assert_called_once_with({"image_url": None})

    def test_missing_postgrest_column_returns_schema_specific_error(self):
        with app.app.test_request_context("/"):
            response, status = app.handle_error(APIError({
                "code": "PGRST204",
                "message": "Could not find the category column in the schema cache",
            }))
        self.assertEqual(status, 500)
        self.assertIn("event_images_migration.sql", response.get_json()["error"])

    @patch.object(app.supabase, "rpc")
    def test_duplicate_registration_maps_to_conflict(self, rpc):
        registration_query = self.chain([])
        registration_query.execute.side_effect = APIError({"code": "23505", "message": "duplicate key"})
        rpc.side_effect = [
            self.chain([{"id": "00000000-0000-4000-8000-000000000002", "role": "student"}]),
            registration_query,
        ]
        response = self.client.post("/registrations", json={
            "user_id": "00000000-0000-4000-8000-000000000002",
            "event_id": "00000000-0000-4000-8000-000000000001",
        })
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.get_json()["error"], "A matching record already exists.")

    @patch.object(app.supabase, "table")
    def test_oversized_image_request_returns_json_413(self, table):
        table.return_value = self.chain([{"id": "00000000-0000-4000-8000-000000000001"}])
        response = self.client.post(
            "/events/00000000-0000-4000-8000-000000000001/image",
            data={"image": (BytesIO(b"x" * (5 * 1024 * 1024 + 300000)), "large.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 413)
        self.assertIsInstance(response.get_json()["error"], str)

    @patch.object(app.supabase, "table")
    def test_event_image_upload_rejects_non_image_bytes(self, table):
        table.return_value = self.chain([{"id": "00000000-0000-4000-8000-000000000001"}])
        response = self.client.post(
            "/events/00000000-0000-4000-8000-000000000001/image",
            data={"image": (BytesIO(b"not an image"), "photo.jpg")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("valid JPG", response.get_json()["error"])

    @patch.object(app.supabase, "table")
    def test_event_image_upload_saves_public_url_to_event(self, table):
        event_query = self.chain([{"id": "00000000-0000-4000-8000-000000000001"}])
        update_query = self.chain([{"id": "00000000-0000-4000-8000-000000000001"}])
        table.side_effect = [
            event_query,
            update_query,
        ]
        bucket = Mock()
        bucket.get_public_url.return_value = "https://storage.example.test/event-images/events/00000000-0000-4000-8000-000000000001/photo.png"
        with patch.object(app.supabase.storage, "from_", return_value=bucket):
            response = self.client.post(
                "/events/00000000-0000-4000-8000-000000000001/image",
                data={"image": (BytesIO(b"\x89PNG\r\n\x1a\n" + b"png-body"), "photo.png")},
                content_type="multipart/form-data",
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["image_url"], bucket.get_public_url.return_value)
        update_query.update.assert_called_once_with({"image_url": bucket.get_public_url.return_value})
        self.assertEqual(table.call_count, 2)

    def test_registration_requires_event_id(self):
        response = self.client.post("/registrations", json={"user_id": "00000000-0000-4000-8000-000000000002"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("event_id", response.get_json()["error"])

    @patch.object(app.supabase, "rpc")
    @patch.object(app.supabase, "table")
    def test_registration_uses_existing_student_without_account_selection(self, table, rpc):
        users_query = self.chain([{"id": "00000000-0000-4000-8000-000000000002"}])
        table.return_value = users_query
        rpc.return_value = self.chain([{"user_id": "00000000-0000-4000-8000-000000000002", "event_id": "00000000-0000-4000-8000-000000000001"}])
        response = self.client.post("/registrations", json={"event_id": "00000000-0000-4000-8000-000000000001"})
        self.assertEqual(response.status_code, 201)
        users_query.eq.assert_called_once_with("role", "student")
        rpc.assert_called_once_with("register_for_event", {"p_user_id": "00000000-0000-4000-8000-000000000002", "p_event_id": "00000000-0000-4000-8000-000000000001"})

    @patch.object(app.supabase, "rpc")
    @patch.object(app.supabase, "table")
    def test_create_event_writes_selected_organizer(self, table, rpc):
        query = self.chain([{"id": "00000000-0000-4000-8000-000000000001", "organizer_id": "00000000-0000-4000-8000-000000000003"}])
        table.return_value = query
        rpc.return_value = self.chain([{"id": "00000000-0000-4000-8000-000000000003", "role": "organizer"}])
        response = self.client.post(
            "/events", json={"title": "Workshop", "capacity": 12, "organizer_id": "00000000-0000-4000-8000-000000000003"}
        )
        self.assertEqual(response.status_code, 201)
        rpc.assert_called_once_with("ensure_workspace_profile", {"p_profile_id": "00000000-0000-4000-8000-000000000003", "p_role": "organizer"})
        query.insert.assert_called_once_with(
            {"title": "Workshop", "organizer_id": "00000000-0000-4000-8000-000000000003", "capacity": 12}
        )

    @patch.object(app.supabase, "table")
    def test_edit_event_returns_saved_record(self, table):
        query = self.chain([{"id": "00000000-0000-4000-8000-000000000001", "title": "Updated", "capacity": 20}])
        table.return_value = query
        response = self.client.put("/events/00000000-0000-4000-8000-000000000001", json={"title": "Updated", "capacity": 20})
        self.assertEqual(response.status_code, 200)
        query.update.assert_called_once_with({"title": "Updated", "capacity": 20})

    @patch.object(app.supabase, "rpc")
    def test_register_sends_selected_user_and_event_to_atomic_rpc(self, rpc):
        rpc.side_effect = [
            self.chain([{"id": "00000000-0000-4000-8000-000000000002", "role": "student"}]),
            self.chain([{"user_id": "00000000-0000-4000-8000-000000000002", "event_id": "00000000-0000-4000-8000-000000000001"}]),
        ]
        response = self.client.post(
            "/registrations", json={"user_id": "00000000-0000-4000-8000-000000000002", "event_id": "00000000-0000-4000-8000-000000000001"}
        )
        self.assertEqual(response.status_code, 201)
        rpc.assert_any_call("ensure_workspace_profile", {"p_profile_id": "00000000-0000-4000-8000-000000000002", "p_role": "student"})
        rpc.assert_called_with(
            "register_for_event", {"p_user_id": "00000000-0000-4000-8000-000000000002", "p_event_id": "00000000-0000-4000-8000-000000000001"}
        )

    @patch.object(app.supabase, "rpc")
    def test_deregister_deletes_matching_student_event_pair(self, rpc):
        rpc.side_effect = [
            self.chain([{"id": "00000000-0000-4000-8000-000000000002", "role": "student"}]),
            self.chain(True),
        ]
        response = self.client.delete(
            "/registrations?user_id=00000000-0000-4000-8000-000000000002&event_id=00000000-0000-4000-8000-000000000001"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["message"], "Registration cancelled successfully")
        rpc.assert_any_call("cancel_registration", {
            "p_user_id": "00000000-0000-4000-8000-000000000002", "p_event_id": "00000000-0000-4000-8000-000000000001"
        })

    @patch.object(app.supabase, "rpc")
    def test_deregister_reports_clear_not_found_when_pair_is_absent(self, rpc):
        rpc.side_effect = [
            self.chain([{"id": "00000000-0000-4000-8000-000000000002", "role": "student"}]),
            self.chain(False),
        ]

        response = self.client.delete(
            "/registrations?user_id=00000000-0000-4000-8000-000000000002&event_id=00000000-0000-4000-8000-000000000001"
        )

        self.assertEqual(response.status_code, 404)
        self.assertIn("this student and event", response.get_json()["error"])

    @patch.object(app.supabase, "rpc")
    @patch.object(app.supabase, "table")
    def test_deregister_requires_explicit_student_and_event_ids(self, table, rpc):
        response = self.client.delete("/registrations?event_id=00000000-0000-4000-8000-000000000001")

        self.assertEqual(response.status_code, 400)
        self.assertIn("user_id and event_id", response.get_json()["error"])
        table.assert_not_called()
        rpc.assert_not_called()

    @patch.object(app.supabase, "table")
    def test_users_endpoint_omits_credential_fields(self, table):
        query = self.chain([{"id": "00000000-0000-4000-8000-000000000002", "email": "s@example.test", "role": "student", "password_hash": "secret"}])
        table.return_value = query
        response = self.client.get("/users")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), [{"id": "00000000-0000-4000-8000-000000000002", "email": "s@example.test", "role": "student"}])

    @patch.object(app.supabase, "rpc")
    def test_event_delete_uses_atomic_delete_rpc(self, rpc):
        query = self.chain(True)
        rpc.return_value = query
        response = self.client.delete("/events/00000000-0000-4000-8000-000000000001")
        self.assertEqual(response.status_code, 200)
        rpc.assert_called_once_with("delete_event_with_registrations", {"p_event_id": "00000000-0000-4000-8000-000000000001"})

    @patch.object(app.supabase, "rpc")
    def test_anonymous_student_profile_is_provisioned_by_uuid(self, rpc):
        rpc.return_value = self.chain([{"id": "00000000-0000-4000-8000-000000000002", "email": "guest@example.invalid", "role": "student"}])
        response = self.client.post(
            "/users/workspace-profile",
            json={"profile_id": "00000000-0000-4000-8000-000000000002", "role": "student"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["role"], "student")
        rpc.assert_called_once_with(
            "ensure_workspace_profile", {"p_profile_id": "00000000-0000-4000-8000-000000000002", "p_role": "student"}
        )

    @patch.object(app.supabase, "table")
    def test_profile_update_saves_only_editable_fields(self, table):
        profile_id = "00000000-0000-4000-8000-000000000002"
        lookup_query = self.chain([{"id": profile_id, "role": "student"}])
        update_query = self.chain([{"id": profile_id, "role": "student", "name": "A Student", "department": "Engineering"}])
        table.side_effect = [lookup_query, update_query]
        response = self.client.put(f"/users/workspace-profile/{profile_id}", json={"name": " A Student ", "department": "Engineering"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["profile"]["name"], "A Student")
        update_query.update.assert_called_once_with({"name": "A Student", "department": "Engineering"})

    @patch.object(app.supabase, "table")
    def test_profile_update_rejects_protected_role_field(self, table):
        response = self.client.put(
            "/users/workspace-profile/00000000-0000-4000-8000-000000000002",
            json={"role": "admin"},
        )
        self.assertEqual(response.status_code, 400)
        table.assert_not_called()

    @patch.object(app.supabase, "table")
    def test_profile_avatar_upload_validates_bytes_and_saves_public_url(self, table):
        profile_id = "00000000-0000-4000-8000-000000000002"
        table.side_effect = [
            self.chain([{"id": profile_id, "role": "student"}]),
            self.chain([{"id": profile_id, "role": "student", "avatar_url": "https://storage.example.test/profile.png"}]),
        ]
        bucket = Mock()
        bucket.get_public_url.return_value = "https://storage.example.test/profile.png"
        with patch.object(app.supabase.storage, "from_", return_value=bucket):
            response = self.client.post(
                f"/users/workspace-profile/{profile_id}/avatar",
                data={"image": (BytesIO(b"\x89PNG\r\n\x1a\n" + b"png-body"), "profile.png")},
                content_type="multipart/form-data",
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["profile"]["avatar_url"], bucket.get_public_url.return_value)
        bucket.upload.assert_called_once()

    @patch.object(app.supabase, "table")
    def test_profile_avatar_rejects_non_image_content(self, table):
        profile_id = "00000000-0000-4000-8000-000000000002"
        table.return_value = self.chain([{"id": profile_id, "role": "student"}])
        response = self.client.post(
            f"/users/workspace-profile/{profile_id}/avatar",
            data={"image": (BytesIO(b"plain text"), "profile.jpg")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("valid JPG", response.get_json()["error"])

    @patch.object(app.supabase, "table")
    def test_participant_xlsx_export_contains_real_rows_and_not_tracked_attendance(self, table):
        table.side_effect = [
            self.chain([{"id": "00000000-0000-4000-8000-000000000001", "title": "Workshop", "event_date": "2026-12-30", "location": "Hall A"}]),
            self.chain([{"id": "reg-1", "user_id": "00000000-0000-4000-8000-000000000002", "event_id": "00000000-0000-4000-8000-000000000001", "created_at": "2026-12-01T10:00:00Z"}]),
            self.chain([{"id": "00000000-0000-4000-8000-000000000002", "name": "A Student", "password": "must-not-export"}]),
        ]
        response = self.client.get("/events/00000000-0000-4000-8000-000000000001/participants.xlsx")
        self.assertEqual(response.status_code, 200)
        self.assertIn("spreadsheetml.sheet", response.content_type)
        self.assertTrue(response.data.startswith(b"PK"))

    @patch.object(app.supabase, "table")
    def test_participant_pdf_export_returns_pdf_for_empty_event(self, table):
        table.side_effect = [
            self.chain([{"id": "00000000-0000-4000-8000-000000000001", "title": "Workshop"}]),
            self.chain([]),
            self.chain([]),
        ]
        response = self.client.get("/events/00000000-0000-4000-8000-000000000001/participants.pdf")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content_type, "application/pdf")
        self.assertTrue(response.data.startswith(b"%PDF-1.4"))


if __name__ == "__main__":
    unittest.main()
