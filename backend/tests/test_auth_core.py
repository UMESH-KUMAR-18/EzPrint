"""Focused tests for authentication primitives."""

import unittest

from app.core.auth import (
    codes_match,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_verification_code,
    normalize_email,
    verify_password,
)
from app.models.user import User


class AuthPrimitiveTests(unittest.TestCase):
    def test_email_and_verification_codes_are_normalized(self) -> None:
        normalized = normalize_email("  Student@Example.edu ")
        digest = hash_verification_code(normalized, "092614")

        self.assertEqual(normalized, "student@example.edu")
        self.assertTrue(codes_match("STUDENT@example.edu", "092614", digest))
        self.assertFalse(codes_match(normalized, "092615", digest))

    def test_password_hash_is_not_reversible_and_verifies(self) -> None:
        hashed = hash_password("deadline-password")

        self.assertNotEqual(hashed, "deadline-password")
        self.assertTrue(verify_password("deadline-password", hashed))
        self.assertFalse(verify_password("wrong-password", hashed))

    def test_access_and_refresh_tokens_have_distinct_types(self) -> None:
        user = User(id=17, email="student@example.edu")
        access_claims = decode_token(create_access_token(user))
        refresh_token, _ = create_refresh_token(user)
        refresh_claims = decode_token(refresh_token)

        self.assertIsNotNone(access_claims)
        self.assertIsNotNone(refresh_claims)
        self.assertEqual(access_claims["type"], "access")
        self.assertEqual(refresh_claims["type"], "refresh")
        self.assertEqual(refresh_claims["sub"], "17")


if __name__ == "__main__":
    unittest.main()
