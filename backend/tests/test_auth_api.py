"""Authentication API flow tests using an isolated SQLite database."""

import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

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


if __name__ == "__main__":
    unittest.main()
