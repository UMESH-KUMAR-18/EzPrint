"""Authentication API flow tests using an isolated SQLite database."""

import re
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.auth import create_access_token, hash_password
from app.core.config import settings
from app.core.db_setting import Base, get_db
from app.models.user import User
from app.main import app


class AuthApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite+pysqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.session_factory = sessionmaker(bind=cls.engine, autoflush=False, autocommit=False)
        Base.metadata.create_all(bind=cls.engine)

        def override_get_db():
            db = cls.session_factory()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=cls.engine)
        cls.engine.dispose()

    def setUp(self) -> None:
        with self.session_factory() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            db.commit()

    def test_email_status_drives_identifier_first_flow(self) -> None:
        url = "/api/v1/auth/email-status"
        fresh = self.client.post(url, json={"email": "new@example.edu"})
        self.assertEqual(fresh.status_code, 200)
        self.assertEqual(fresh.json(), {"exists": False, "has_password": False, "has_google": False})

        with self.session_factory() as db:
            db.add(User(email="pw@example.edu", password_hash="x"))
            db.add(User(email="g@example.edu", google_sub="google-123"))
            db.commit()

        self.assertEqual(
            self.client.post(url, json={"email": "  PW@Example.edu "}).json(),
            {"exists": True, "has_password": True, "has_google": False},
        )
        self.assertEqual(
            self.client.post(url, json={"email": "g@example.edu"}).json(),
            {"exists": True, "has_password": False, "has_google": True},
        )
        self.assertEqual(self.client.post(url, json={"email": "not-an-email"}).status_code, 422)

    def test_signup_login_refresh_rotation_and_logout(self) -> None:
        delivered: dict[str, str] = {}
        with patch(
            "app.api.v1.endpoints.auth._send_verification_email",
            side_effect=lambda email, code: delivered.update(email=email, code=code),
        ):
            registered = self.client.post(
                "/api/v1/auth/register",
                json={
                    "email": "Student@Example.edu",
                    "password": "deadline-password",
                    "full_name": "Ez Student",
                },
            )
        self.assertEqual(registered.status_code, 202)

        verified = self.client.post(
            "/api/v1/auth/verify-email",
            json={"email": "student@example.edu", "code": delivered["code"]},
        )
        self.assertEqual(verified.status_code, 200)
        self.assertEqual(verified.json()["user"]["email"], "student@example.edu")

        login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "STUDENT@example.edu", "password": "deadline-password"},
        )
        self.assertEqual(login.status_code, 200)
        old_refresh = login.json()["refresh_token"]

        rotated = self.client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": old_refresh},
        )
        self.assertEqual(rotated.status_code, 200)
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/refresh",
                json={"refresh_token": old_refresh},
            ).status_code,
            401,
        )

        logout = self.client.post(
            "/api/v1/auth/logout",
            json={"refresh_token": rotated.json()["refresh_token"]},
        )
        self.assertEqual(logout.status_code, 204)

    def test_signup_code_resend_is_rate_limited(self) -> None:
        with patch("app.api.v1.endpoints.auth._send_verification_email"):
            first = self.client.post(
                "/api/v1/auth/register",
                json={"email": "student@example.edu", "password": "deadline-password"},
            )
            second = self.client.post(
                "/api/v1/auth/register",
                json={"email": "student@example.edu", "password": "deadline-password"},
            )

        self.assertEqual(first.status_code, 202)
        self.assertEqual(second.status_code, 429)

    def test_unverified_signup_code_cannot_create_account(self) -> None:
        with patch(
            "app.api.v1.endpoints.auth._send_verification_email",
            side_effect=lambda email, code: None,
        ):
            self.client.post(
                "/api/v1/auth/register",
                json={"email": "student@example.edu", "password": "deadline-password"},
            )

        invalid = self.client.post(
            "/api/v1/auth/verify-email",
            json={"email": "student@example.edu", "code": "000000"},
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/login",
                json={"email": "student@example.edu", "password": "deadline-password"},
            ).status_code,
            401,
        )

    def test_google_signin_links_to_existing_email_account(self) -> None:
        with self.session_factory() as db:
            user = User(email="student@example.edu", full_name="Ez Student")
            db.add(user)
            db.commit()
            existing_id = user.id

        original_client_id = settings.GOOGLE_WEB_CLIENT_ID
        settings.GOOGLE_WEB_CLIENT_ID = "test-web-client-id"
        try:
            with patch(
                "app.api.v1.endpoints.auth.id_token.verify_oauth2_token",
                return_value={
                    "aud": "test-web-client-id",
                    "email": "STUDENT@example.edu",
                    "email_verified": True,
                    "sub": "google-user-123",
                    "name": "Ez Student",
                },
            ):
                response = self.client.post(
                    "/api/v1/auth/google",
                    json={"id_token": "verified-test-token"},
                )
        finally:
            settings.GOOGLE_WEB_CLIENT_ID = original_client_id

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["id"], existing_id)
        with self.session_factory() as db:
            linked_user = db.get(User, existing_id)
            self.assertEqual(linked_user.google_sub, "google-user-123")


    # ------------------------------------------------------------ password reset & change

    def _mailbox(self):
        """Patch the email sender; returns a list of (to, subject, code-or-None)."""
        sent: list[tuple[str, str, str | None]] = []

        def capture(email, subject, html, failure_detail):
            match = re.search(r">(\d{6})</div>", html)
            sent.append((email, subject, match.group(1) if match else None))

        return sent, patch("app.api.v1.endpoints.auth._send_email", side_effect=capture)

    def _user(self, email="reader@example.edu", password="old-password-1", google_sub=None) -> int:
        with self.session_factory() as db:
            user = User(email=email, password_hash=hash_password(password) if password else None, google_sub=google_sub)
            db.add(user)
            db.commit()
            return user.id

    def _bearer(self, user_id: int) -> dict[str, str]:
        with self.session_factory() as db:
            return {"Authorization": f"Bearer {create_access_token(db.get(User, user_id))}"}

    def test_forgot_password_resets_with_email_code_and_signs_out_other_devices(self) -> None:
        self._user()
        old_session = self.client.post("/api/v1/auth/login", json={"email": "reader@example.edu", "password": "old-password-1"})
        self.assertEqual(old_session.status_code, 200)
        sent, mail = self._mailbox()
        with mail:
            unknown = self.client.post("/api/v1/auth/password/forgot", json={"email": "nobody@example.edu"})
            self.assertEqual(unknown.status_code, 404)
            asked = self.client.post("/api/v1/auth/password/forgot", json={"email": " Reader@Example.edu "})
            self.assertEqual(asked.status_code, 202)
            self.assertEqual(self.client.post("/api/v1/auth/password/forgot", json={"email": "reader@example.edu"}).status_code, 429)
            code = sent[0][2]
            self.assertEqual(sent[0][0], "reader@example.edu")
            self.assertRegex(code, r"^\d{6}$")

            wrong = "000000" if code != "000000" else "111111"
            self.assertEqual(self.client.post("/api/v1/auth/password/verify-code", json={"email": "reader@example.edu", "code": wrong}).status_code, 400)
            self.assertEqual(self.client.post("/api/v1/auth/password/verify-code", json={"email": "reader@example.edu", "code": code}).status_code, 200)
            short = self.client.post("/api/v1/auth/password/reset", json={"email": "reader@example.edu", "code": code, "new_password": "short"})
            self.assertEqual(short.status_code, 422)
            reset = self.client.post("/api/v1/auth/password/reset", json={"email": "reader@example.edu", "code": code, "new_password": "brand-new-pass"})
            self.assertEqual(reset.status_code, 200, reset.text)
            self.assertTrue(reset.json()["user"]["has_password"])
            self.assertEqual(sent[-1][1], "Your EzPrint password was changed")

        # The code is single-use, other devices are signed out, and only the new password works.
        replay = self.client.post("/api/v1/auth/password/reset", json={"email": "reader@example.edu", "code": code, "new_password": "another-pass-9"})
        self.assertEqual(replay.status_code, 400)
        self.assertEqual(self.client.post("/api/v1/auth/refresh", json={"refresh_token": old_session.json()["refresh_token"]}).status_code, 401)
        self.assertEqual(self.client.post("/api/v1/auth/refresh", json={"refresh_token": reset.json()["refresh_token"]}).status_code, 200)
        self.assertEqual(self.client.post("/api/v1/auth/login", json={"email": "reader@example.edu", "password": "old-password-1"}).status_code, 401)
        self.assertEqual(self.client.post("/api/v1/auth/login", json={"email": "reader@example.edu", "password": "brand-new-pass"}).status_code, 200)

    def test_reset_code_locks_after_five_wrong_guesses(self) -> None:
        self._user()
        sent, mail = self._mailbox()
        with mail:
            self.client.post("/api/v1/auth/password/forgot", json={"email": "reader@example.edu"})
        code = sent[0][2]
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            self.client.post("/api/v1/auth/password/verify-code", json={"email": "reader@example.edu", "code": wrong})
        locked = self.client.post("/api/v1/auth/password/reset", json={"email": "reader@example.edu", "code": code, "new_password": "brand-new-pass"})
        self.assertEqual(locked.status_code, 429)

    def test_signed_in_change_needs_current_password_and_email_code(self) -> None:
        user_id = self._user()
        headers = self._bearer(user_id)
        url_code, url_change = "/api/v1/auth/password/change-code", "/api/v1/auth/password/change"
        self.assertEqual(self.client.post(url_code, json={"current_password": "old-password-1"}).status_code, 401)
        sent, mail = self._mailbox()
        with mail:
            bad = self.client.post(url_code, json={"current_password": "not-my-password"}, headers=headers)
            self.assertEqual(bad.status_code, 400)
            self.assertEqual(sent, [])  # no email for a wrong password
            ok = self.client.post(url_code, json={"current_password": "old-password-1"}, headers=headers)
            self.assertEqual(ok.status_code, 202)
            code = sent[0][2]

            same = self.client.post(url_change, json={"current_password": "old-password-1", "new_password": "old-password-1", "code": code}, headers=headers)
            self.assertEqual(same.status_code, 400)
            wrong = "000000" if code != "000000" else "111111"
            self.assertEqual(self.client.post(url_change, json={"current_password": "old-password-1", "new_password": "fresh-password-2", "code": wrong}, headers=headers).status_code, 400)
            changed = self.client.post(url_change, json={"current_password": "old-password-1", "new_password": "fresh-password-2", "code": code}, headers=headers)
            self.assertEqual(changed.status_code, 200, changed.text)

        self.assertEqual(self.client.post("/api/v1/auth/login", json={"email": "reader@example.edu", "password": "fresh-password-2"}).status_code, 200)
        # A reset code is never accepted for a change, and vice versa.
        with mail:
            self.client.post("/api/v1/auth/password/forgot", json={"email": "reader@example.edu"})
        reset_code = sent[-1][2]
        cross = self.client.post(url_change, json={"current_password": "fresh-password-2", "new_password": "third-password-3", "code": reset_code}, headers=headers)
        self.assertEqual(cross.status_code, 400)

    def test_wrong_current_password_is_rate_limited(self) -> None:
        headers = self._bearer(self._user())
        for _ in range(5):
            self.assertEqual(self.client.post("/api/v1/auth/password/change-code", json={"current_password": "guess-123456"}, headers=headers).status_code, 400)
        sent, mail = self._mailbox()
        with mail:
            blocked = self.client.post("/api/v1/auth/password/change-code", json={"current_password": "old-password-1"}, headers=headers)
        self.assertEqual(blocked.status_code, 429)
        self.assertEqual(sent, [])

    def test_google_only_account_can_set_a_first_password(self) -> None:
        headers = self._bearer(self._user(email="g@example.edu", password=None, google_sub="google-1"))
        sent, mail = self._mailbox()
        with mail:
            self.assertEqual(self.client.post("/api/v1/auth/password/change-code", json={}, headers=headers).status_code, 202)
            done = self.client.post("/api/v1/auth/password/change", json={"new_password": "first-password-1", "code": sent[0][2]}, headers=headers)
        self.assertEqual(done.status_code, 200, done.text)
        self.assertTrue(done.json()["user"]["has_password"])
        self.assertTrue(done.json()["user"]["has_google"])
        self.assertEqual(self.client.post("/api/v1/auth/login", json={"email": "g@example.edu", "password": "first-password-1"}).status_code, 200)


if __name__ == "__main__":
    unittest.main()
