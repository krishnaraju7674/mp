import datetime
import hashlib
import hmac
import os
import secrets
import time
from pathlib import Path
from typing import Optional

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from database import get_db
import models


bearer_scheme = HTTPBearer(auto_error=False)
PASSWORD_ITERATIONS = 310_000
TOKEN_LIFETIME_MINUTES = 30
AUTH_SECRET_KEY_FILE = Path(__file__).with_name(".auth_secret_key")


def _jwt_secret() -> str:
    configured_secret = os.getenv("AUTH_SECRET_KEY")
    if configured_secret:
        if len(configured_secret) < 32:
            raise HTTPException(
                status_code=503,
                detail="AUTH_SECRET_KEY must contain at least 32 characters when configured.",
            )
        return configured_secret

    try:
        secret = AUTH_SECRET_KEY_FILE.read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        secret = secrets.token_urlsafe(48)
        try:
            file_descriptor = os.open(
                AUTH_SECRET_KEY_FILE,
                os.O_CREAT | os.O_EXCL | os.O_WRONLY,
                0o600,
            )
        except FileExistsError:
            for _ in range(100):
                try:
                    secret = AUTH_SECRET_KEY_FILE.read_text(encoding="utf-8").strip()
                    if secret:
                        break
                except FileNotFoundError:
                    pass
                time.sleep(0.01)
            else:
                raise HTTPException(
                    status_code=503,
                    detail="The authentication signing key could not be initialized.",
                )
        else:
            with os.fdopen(file_descriptor, "w", encoding="utf-8") as key_file:
                key_file.write(secret)
                key_file.flush()
                os.fsync(key_file.fileno())

    if len(secret) < 32:
        raise HTTPException(
            status_code=503,
            detail="The stored authentication signing key is invalid.",
        )
    return secret


def hash_password(password: str) -> str:
    if len(password) < 6:
        raise ValueError("Password must contain at least 6 characters.")
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS
    )
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    if encoded == "supabase":
        return False
    if not encoded.startswith("pbkdf2_sha256$"):
        return hmac.compare_digest(password.encode(), encoded.encode())
    try:
        algorithm, iterations_text, salt_hex, expected_hex = encoded.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        iterations = int(iterations_text)
        if iterations < 100_000 or iterations > 1_000_000:
            return False
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), iterations
        ).hex()
        return hmac.compare_digest(actual, expected_hex)
    except (ValueError, TypeError):
        return False


def create_access_token(user: models.User) -> str:
    now = datetime.datetime.now(datetime.timezone.utc)
    return jwt.encode(
        {
            "sub": user.id,
            "role": user.role,
            "iat": now,
            "exp": now + datetime.timedelta(minutes=TOKEN_LIFETIME_MINUTES),
        },
        _jwt_secret(),
        algorithm="HS256",
    )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> models.User:
    if credentials is None:
        raise HTTPException(status_code=401, detail="An access token is required.")
    try:
        claims = jwt.decode(
            credentials.credentials,
            _jwt_secret(),
            algorithms=["HS256"],
            options={"require": ["sub", "exp"]},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired access token.") from exc

    user = db.query(models.User).filter(models.User.id == claims["sub"]).first()
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Authenticated account is inactive or no longer exists.")
    return user


def require_admin(user: models.User = Depends(get_current_user)) -> models.User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator access is required.")
    return user
