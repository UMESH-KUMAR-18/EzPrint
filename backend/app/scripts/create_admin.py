"""Create (or promote) an admin account for the operations panel.

Usage (from the backend folder):
    .venv\\Scripts\\python.exe -m app.scripts.create_admin admin@example.com
The password is prompted for and never echoed. Existing users are promoted to admin; pass
--reset-password to also replace their password.
"""

import argparse
import getpass
import sys

from sqlalchemy import select

from app.core.auth import hash_password, normalize_email
from app.core.db_setting import SessionLocal, init_db
from app.models.user import User


def main() -> int:
    parser = argparse.ArgumentParser(description="Create or promote an EzPrint admin.")
    parser.add_argument("email")
    parser.add_argument("--name", default="EzPrint Admin")
    parser.add_argument("--reset-password", action="store_true")
    args = parser.parse_args()

    init_db()
    email = normalize_email(args.email)
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        needs_password = user is None or args.reset_password or not user.password_hash
        password = None
        if needs_password:
            password = getpass.getpass("Admin password (min 8 chars): ")
            if len(password) < 8 or password != getpass.getpass("Repeat password: "):
                print("Passwords must match and be at least 8 characters.", file=sys.stderr)
                return 1
        if user is None:
            user = User(email=email, full_name=args.name, is_admin=True)
            db.add(user)
        user.is_admin = True
        if password:
            user.password_hash = hash_password(password)
        db.commit()
        print(f"{email} is now an admin. Sign in at http://localhost:8000/admin/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
