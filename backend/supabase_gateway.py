"""FastAPI-only Supabase Auth and private report storage."""
import os
import re
from pathlib import Path
from uuid import UUID

import httpx
from dotenv import dotenv_values
from fastapi import HTTPException

settings = {**dotenv_values(Path(__file__).resolve().parents[1] / ".env"), **os.environ}
url = (settings.get("VITE_SUPABASE_URL") or "").rstrip("/")
anon = settings.get("VITE_SUPABASE_ANON_KEY")
service = settings.get("SUPABASE_SERVICE_ROLE_KEY")
enabled = settings.get("CDSS_SUPABASE", "on" if url or anon else "off") == "on"
BUCKET = "cdss-private-reports"


def request(method, path, *, storage=False, content_type=None, **kwargs):
    key = service if storage else anon
    if not enabled or not key or not re.fullmatch(r"https://[a-z0-9]+\.supabase\.co", url):
        raise HTTPException(503, "Supabase configuration is incomplete.")
    headers = {"apikey": key}
    if storage and not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    if content_type:
        headers["Content-Type"] = content_type
    try:
        return httpx.request(method, url + path, headers=headers, timeout=30, **kwargs)
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Cannot reach Supabase. Please retry.") from exc


def authenticate(email, password, *, signup=False):
    path = "/auth/v1/signup" if signup else "/auth/v1/token?grant_type=password"
    response = request("POST", path, json={"email": email, "password": password})
    if response.status_code == 429:
        raise HTTPException(429, "Too many authentication requests. Please try again later.")
    if response.status_code >= 500 or response.status_code in (401, 403):
        raise HTTPException(503, "Supabase authentication is unavailable.")
    data = response.json()
    if response.is_error:
        code = data.get("error_code")
        if code == "email_not_confirmed":
            raise HTTPException(403, "Confirm your email before signing in.")
        if signup and code in ("user_already_exists", "email_exists"):
            # A previous request may have created the identity before a DB rollback.
            return authenticate(email, password)
        if signup:
            raise HTTPException(422, data.get("msg") or "Supabase rejected registration.")
        raise HTTPException(401, "Invalid email or password.")
    identity = data.get("user") or data
    if signup and identity.get("identities") == []:
        raise HTTPException(409, "This address is already registered. Sign in or reset your password.")
    if (identity.get("email") or "").lower() != email or not identity.get("id"):
        raise HTTPException(502, "Supabase did not return a matching account.")
    if not signup and not data.get("access_token"):
        raise HTTPException(401, "Supabase did not verify the account.")
    return str(UUID(identity["id"])), bool(data.get("access_token"))


def object_request(method, name, **kwargs):
    if not re.fullmatch(r"[a-f0-9-]{36}\.[a-z0-9]+", name):
        raise HTTPException(400, "Invalid report object name.")
    response = request(method, f"/storage/v1/object/{BUCKET}/{name}", storage=True, **kwargs)
    if not response.is_success:
        raise HTTPException(503, "Private report storage is unavailable.")
    return response.content


def upload(name, content, content_type):
    bucket = request("GET", f"/storage/v1/bucket/{BUCKET}", storage=True)
    if not bucket.is_success or bucket.json().get("public") is not False:
        raise HTTPException(503, "A private report bucket is required.")
    object_request("POST", name, content=content, content_type=content_type)
