import asyncio
import re
import socket
from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from supabase import AsyncClient

from .cache import cache_get, cache_set
from .config import get_settings
from .database import get_db
from .plans import get_owner_subscription
from .privacy import decrypt_pii

bearer = HTTPBearer(auto_error=False)


TRUSTED_PROVIDERS = {
    "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
    "yahoo.com", "yahoo.in", "yahoo.co.in", "icloud.com", "me.com",
    "proton.me", "protonmail.com", "zoho.com", "zoho.in", "aol.com", "rediffmail.com",
}
BLOCKED_DOMAINS = {
    "mailinator.com", "tempmail.com", "guerrillamail.com", "yopmail.com", "10minutemail.com",
    "trashmail.com", "fakeinbox.com", "throwawaymail.com", "getnada.com", "dispostable.com",
}


def validate_real_email(email: str) -> str:
    clean = email.strip().lower()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", clean):
        raise HTTPException(400, "Enter a valid email address")
    domain = clean.rsplit("@", 1)[1]
    if domain in BLOCKED_DOMAINS or domain.endswith((".local", ".test", ".example", ".invalid")):
        raise HTTPException(400, "Temporary or fake email domains are not allowed. Use your real Google, Microsoft, Yahoo, or company email.")
    if domain not in TRUSTED_PROVIDERS:
        try:
            socket.getaddrinfo(domain, None)
        except socket.gaierror:
            raise HTTPException(400, f"Email domain '{domain}' could not be verified. Use a real email provider.")
        except OSError:
            raise HTTPException(400, f"Email domain '{domain}' could not be verified. Use a real email provider.")
    return clean


class CurrentUser(BaseModel):
    id: UUID
    full_name: str
    role: str
    warehouse_id: UUID | None = None
    warehouse_ids: list[str] = []
    owner_id: UUID | None = None
    employee_code: str | None = None
    email: str | None = None
    aal: str = "aal1"
    is_super_admin: bool = False
    subscription_tier: str = "tier_4"
    features: dict[str, bool] = {}
    seat_limit: int | None = None
    warehouse_limit: int | None = None
    labels_daily_limit: int | None = None
    trial_uses_used: int = 0
    trial_uses_limit: int | None = None


@lru_cache
def jwks_client() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{get_settings().SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json")


def decode_token(token: str) -> dict:
    alg = jwt.get_unverified_header(token).get("alg")
    if alg == "HS256" and get_settings().SUPABASE_JWT_SECRET:
        key = get_settings().SUPABASE_JWT_SECRET
    elif alg in ("ES256", "RS256"):
        key = jwks_client().get_signing_key_from_jwt(token).key
    else:
        raise jwt.InvalidAlgorithmError("Unsupported algorithm")
    return jwt.decode(token, key, algorithms=[alg], audience="authenticated",
                      options={"require": ["exp", "sub"]})


async def owner_employee_code_map(db: AsyncClient, owner_id: str) -> dict[str, str]:
    cached = cache_get(f"codes:{owner_id}")
    if cached is not None:
        return cached
    rows = (
        await db.table("profiles")
        .select("id,employee_code,created_at")
        .eq("owner_id", owner_id)
        .order("created_at")
        .order("id")
        .execute()
    ).data
    result: dict[str, str] = {}
    used: set[int] = set()
    missing: list[str] = []
    for r in rows:
        code = (r.get("employee_code") or "").strip()
        if code.startswith("EMP-") and code[4:].isdigit():
            result[r["id"]] = code
            used.add(int(code[4:]))
        else:
            missing.append(r["id"])
    next_num = 0
    for uid in missing:
        while next_num in used:
            next_num += 1
        result[uid] = f"EMP-{next_num:04d}"
        used.add(next_num)
    return cache_set(f"codes:{owner_id}", result, ttl_seconds=30.0)


async def list_all_auth_users(db: AsyncClient) -> list:
    cached = cache_get("auth_users_all")
    if cached is not None:
        return cached
    all_users: list = []
    page = 1
    while True:
        batch = await db.auth.admin.list_users(page=page, per_page=1000)
        if not batch:
            break
        all_users.extend(batch)
        if len(batch) < 1000:
            break
        page += 1
    return cache_set("auth_users_all", all_users, ttl_seconds=30.0)


async def _owner_warehouse_ids(db: AsyncClient, oid: str) -> list[str]:
    cached = cache_get(f"wh:{oid}")
    if cached is not None:
        return cached
    wh_res = await db.table("warehouses").select("id").eq("owner_id", oid).execute()
    return cache_set(f"wh:{oid}", [w["id"] for w in (wh_res.data or [])], ttl_seconds=30.0)


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncClient = Depends(get_db),
) -> CurrentUser:
    if creds is None:
        raise HTTPException(401, "Missing bearer token")
    try:
        claims = await asyncio.to_thread(decode_token, creds.credentials)
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token")
    uid = claims["sub"]
    cached_prof = cache_get(f"prof:{uid}")
    if cached_prof is not None:
        row = dict(cached_prof)
    else:
        res = await db.table("profiles").select("*").eq("id", uid).execute()
        if not res.data:
            raise HTTPException(403, "No profile assigned to this account")
        row = dict(cache_set(f"prof:{uid}", res.data[0], ttl_seconds=15.0))
    email = (claims.get("email") or "").strip().lower()
    admin_emails = {e.strip().lower() for e in (get_settings().SUPER_ADMIN_EMAILS or "").split(",") if e.strip()}
    is_super_admin = bool(email and email in admin_emails) or row.get("role") == "super_admin"

    oid = str(row.get("owner_id") or row["id"])
    code_map, sub, wh_ids = await asyncio.gather(
        owner_employee_code_map(db, oid),
        get_owner_subscription(db, oid),
        _owner_warehouse_ids(db, oid),
    )
    if not is_super_admin and row.get("role") != "super_admin":
        if sub.get("status") == "suspended":
            raise HTTPException(403, "This KARGO workspace has been suspended by KARGO Admin. Contact support to restore access.")
        restricted = sub.get("restricted_portals") or []
        if row.get("role") in restricted:
            raise HTTPException(403, f"Access to the {str(row.get('role')).upper()} portal has been restricted by KARGO Admin.")
    row["warehouse_ids"] = wh_ids
    row["full_name"] = decrypt_pii(oid, row.get("full_name"))
    row["employee_code"] = code_map.get(row["id"], row.get("employee_code"))
    row["email"] = claims.get("email")
    row["aal"] = claims.get("aal", "aal1")
    row["is_super_admin"] = is_super_admin
    row["subscription_tier"] = sub["tier"]
    row["features"] = sub["features"]
    row["seat_limit"] = sub["seat_limit"]
    row["warehouse_limit"] = sub["warehouse_limit"]
    row["labels_daily_limit"] = sub["labels_daily_limit"]
    row["trial_uses_used"] = sub.get("trial_uses_used", 0)
    row["trial_uses_limit"] = sub.get("trial_uses_limit")
    return CurrentUser(**row)


def require_feature(feature_key: str, min_tier_label: str):
    async def dependency(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.subscription_tier == "free_trial" and user.trial_uses_limit is not None and user.trial_uses_used >= user.trial_uses_limit:
            raise HTTPException(402, f"Free trial limit reached ({user.trial_uses_used}/{user.trial_uses_limit} uses). Please choose a subscription plan to continue.")
        if not user.features.get(feature_key, False):
            raise HTTPException(403, f"Upgrade to {min_tier_label} to unlock this feature.")
        return user

    return dependency


def require_roles(roles: list[str]):
    async def dependency(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(403, "Insufficient role")
        return user

    return dependency


def scoped_warehouse(user: CurrentUser, requested: UUID | None) -> UUID | None:
    """Owners may query any of their own warehouses; everyone else is pinned to their assigned warehouse."""
    if user.role == "owner":
        if requested and str(requested) not in user.warehouse_ids:
            raise HTTPException(403, "Warehouse does not belong to your organization")
        return requested
    if requested and requested != user.warehouse_id:
        raise HTTPException(403, "Warehouse not assigned to you")
    return user.warehouse_id


def owner_scope_id(user: CurrentUser) -> str:
    return str(user.owner_id or user.id)


async def owner_warehouse_ids(db: AsyncClient, user: CurrentUser) -> list[str]:
    if user.warehouse_ids:
        return user.warehouse_ids
    oid = owner_scope_id(user)
    rows = (await db.table("warehouses").select("id").eq("owner_id", oid).execute()).data
    return [r["id"] for r in rows]
