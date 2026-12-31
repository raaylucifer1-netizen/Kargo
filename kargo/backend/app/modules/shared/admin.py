import hashlib
import hmac
import json
import secrets
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from uuid import UUID

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from postgrest.exceptions import APIError
from supabase import AsyncClient

from ...core.cache import invalidate_owner_cache
from ...core.config import get_settings
from ...core.database import get_db
from ...core.plans import PAID_TIER_ORDER, TIER_CONFIG, quarterly_breakdown, resolve_plan
from ...core.security import CurrentUser, get_current_user, list_all_auth_users
from ...schemas.wms import AdminGrantPlanInput, AdminVaultSetupInput, AdminVaultUnlockInput, AppReleaseCreateInput

router = APIRouter(prefix="/api/admin", tags=["super-admin"])
public_router = APIRouter(prefix="/api/app", tags=["app-updates"])


async def require_super_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if not user.is_super_admin and user.role != "super_admin":
        raise HTTPException(403, "Super-Admin access required")
    return user


def _hash_vault_password(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
    return f"{salt}${dk}"


def _verify_vault_password(password: str, stored: str) -> bool:
    if "$" not in stored:
        return False
    salt, expected = stored.split("$", 1)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
    return hmac.compare_digest(dk, expected)


def _issue_vault_token(admin_id: str, username: str) -> str:
    secret = get_settings().SUPABASE_JWT_SECRET or get_settings().SUPABASE_SERVICE_ROLE_KEY
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": admin_id,
            "vault_user": username,
            "scope": "kargo_super_admin_vault",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(hours=12)).timestamp()),
        },
        secret,
        algorithm="HS256",
    )


def _require_vault(
    user: CurrentUser = Depends(require_super_admin),
    x_admin_vault_token: str | None = Header(None, alias="X-Admin-Vault-Token"),
) -> CurrentUser:
    if not x_admin_vault_token:
        raise HTTPException(403, "Admin Vault unlock required")
    secret = get_settings().SUPABASE_JWT_SECRET or get_settings().SUPABASE_SERVICE_ROLE_KEY
    try:
        claims = jwt.decode(x_admin_vault_token, secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(403, "Admin Vault session expired or invalid")
    if claims.get("scope") != "kargo_super_admin_vault" or claims.get("sub") != str(user.id):
        raise HTTPException(403, "Admin Vault authorization mismatch")
    return user


@router.get("/vault/status")
async def vault_status(
    user: CurrentUser = Depends(require_super_admin),
    x_admin_vault_token: str | None = Header(None, alias="X-Admin-Vault-Token"),
    db: AsyncClient = Depends(get_db),
):
    rows = (await db.table("super_admin_vault").select("id,username").eq("admin_user_id", str(user.id)).limit(1).execute()).data
    initialized = bool(rows)
    unlocked = False
    if initialized and x_admin_vault_token:
        try:
            _require_vault(user, x_admin_vault_token)
            unlocked = True
        except HTTPException:
            unlocked = False
    return {"initialized": initialized, "unlocked": unlocked, "username_hint": rows[0]["username"] if rows else None}


@router.post("/vault/setup")
async def vault_setup(
    body: AdminVaultSetupInput,
    user: CurrentUser = Depends(require_super_admin),
    db: AsyncClient = Depends(get_db),
):
    existing = (await db.table("super_admin_vault").select("id").eq("admin_user_id", str(user.id)).limit(1).execute()).data
    if existing:
        raise HTTPException(409, "Admin Vault is already initialized. Please unlock with your credentials.")
    uname = body.username.strip().lower()
    pw_hash = _hash_vault_password(body.password)
    try:
        await db.table("super_admin_vault").insert({
            "admin_user_id": str(user.id),
            "username": uname,
            "password_hash": pw_hash,
        }).execute()
    except APIError as e:
        raise HTTPException(400, f"Could not initialize Admin Vault: {e.message}")
    return {"vault_token": _issue_vault_token(str(user.id), uname), "username": uname}


@router.post("/vault/unlock")
async def vault_unlock(
    body: AdminVaultUnlockInput,
    user: CurrentUser = Depends(require_super_admin),
    db: AsyncClient = Depends(get_db),
):
    rows = (await db.table("super_admin_vault").select("*").eq("admin_user_id", str(user.id)).limit(1).execute()).data
    if not rows:
        raise HTTPException(404, "Admin Vault not initialized yet")
    rec = rows[0]
    if rec["username"] != body.username.strip().lower() or not _verify_vault_password(body.password, rec["password_hash"]):
        raise HTTPException(403, "Invalid Admin Vault username or password")
    return {"vault_token": _issue_vault_token(str(user.id), rec["username"]), "username": rec["username"]}


@router.post("/gateway-login")
async def admin_gateway_login(
    body: dict,
    db: AsyncClient = Depends(get_db),
):
    """
    Allows the same email to have a separate Admin Password from its Owner Password.
    If email is in SUPER_ADMIN_EMAILS and password matches super_admin_vault, mints a real
    Supabase session and signals Gateway to redirect to kargoadmin.vercel.app.
    """
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    s = get_settings()
    admin_emails = {e.strip().lower() for e in (s.SUPER_ADMIN_EMAILS or "").split(",") if e.strip()}
    if not email or email not in admin_emails or not password:
        return {"matched": False}

    users = await list_all_auth_users(db)
    target = next((u for u in users if (u.email or "").lower() == email), None)
    if not target:
        return {"matched": False}

    uid = str(target.id)
    rows = (await db.table("super_admin_vault").select("*").eq("admin_user_id", uid).limit(1).execute()).data
    if not rows:
        return {"matched": False}

    rec = rows[0]
    if not _verify_vault_password(password, rec["password_hash"]):
        return {"matched": False}

    try:
        link_res = await db.auth.admin.generate_link({"type": "magiclink", "email": email})
        hashed_token = link_res.properties.hashed_token
        req = urllib.request.Request(
            f"{s.SUPABASE_URL.rstrip('/')}/auth/v1/verify",
            data=json.dumps({"token_hash": hashed_token, "type": "magiclink"}).encode(),
            headers={"apikey": s.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            sess = json.loads(resp.read().decode())
        return {
            "matched": True,
            "access_token": sess["access_token"],
            "refresh_token": sess["refresh_token"],
            "uid": uid,
        }
    except Exception:
        return {"matched": False}


@router.get("/owners")
async def list_owners_summary(
    user: CurrentUser = Depends(_require_vault),
    db: AsyncClient = Depends(get_db),
):
    """
    Strictly privacy-locked overview for KARGO Super-Admin:
    Returns ONLY Owner account details + integer staff/warehouse counts + subscription/billing status.
    Never exposes employee names, emails, salaries, or warehouse stock/inventory.
    """
    profiles = (
        await db.table("profiles")
        .select("id,owner_id,role,full_name,created_at")
        .execute()
    ).data
    warehouses = (await db.table("warehouses").select("id,owner_id,name,location").execute()).data
    subs = (await db.table("owner_subscriptions").select("*").execute()).data
    auth_users = await list_all_auth_users(db)

    auth_map = {
        str(u.id): {
            "email": u.email,
            "last_sign_in_at": str(u.last_sign_in_at) if u.last_sign_in_at else None,
        }
        for u in auth_users
    }
    sub_map = {s["owner_id"]: s for s in subs}

    staff_counts: dict[str, int] = {}
    for p in profiles:
        oid = p.get("owner_id") or p["id"]
        if p.get("role") != "super_admin":
            staff_counts[oid] = staff_counts.get(oid, 0) + 1

    wh_counts: dict[str, int] = {}
    primary_wh: dict[str, dict] = {}
    for w in warehouses:
        oid = w.get("owner_id")
        if oid:
            wh_counts[oid] = wh_counts.get(oid, 0) + 1
            primary_wh.setdefault(oid, w)

    owners_list = []
    for p in profiles:
        if p.get("role") != "owner":
            continue
        oid = p["id"]
        sub = sub_map.get(oid, {})
        plan = resolve_plan(sub.get("tier") or "free_trial")
        wh = primary_wh.get(oid, {})
        au = auth_map.get(oid, {})
        owners_list.append({
            "owner_id": oid,
            "full_name": p["full_name"],
            "email": au.get("email"),
            "business_name": wh.get("name") or "—",
            "city": wh.get("location") or "—",
            "staff_count": staff_counts.get(oid, 0),
            "warehouse_count": wh_counts.get(oid, 0),
            "tier": plan["tier"],
            "tier_name": plan["name"],
            "billing_cycle": sub.get("billing_cycle") or "monthly",
            "status": sub.get("status") or "trialing",
            "restricted_portals": sub.get("restricted_portals") or [],
            "installment_stage": int(sub.get("installment_stage") or 1),
            "amount_paid_inr": float(sub.get("amount_paid_inr") or 0),
            "amount_remaining_inr": float(sub.get("amount_remaining_inr") or 0),
            "next_due_at": sub.get("next_due_at"),
            "current_period_end": sub.get("current_period_end"),
            "created_at": p.get("created_at"),
            "last_sign_in_at": au.get("last_sign_in_at"),
        })

    owners_list.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    tiers_info = [
        {**TIER_CONFIG[t], "quarterly": quarterly_breakdown(TIER_CONFIG[t]["price_annual"])}
        for t in PAID_TIER_ORDER
    ]
    return {
        "owners": owners_list,
        "totals": {
            "total_owners": len(owners_list),
            "total_staff_seats": sum(o["staff_count"] for o in owners_list),
            "total_collected_inr": round(sum(o["amount_paid_inr"] for o in owners_list), 2),
            "total_remaining_inr": round(sum(o["amount_remaining_inr"] for o in owners_list), 2),
        },
        "tiers": tiers_info,
    }


@router.post("/owners/{owner_id}/grant-plan")
async def grant_owner_plan(
    owner_id: UUID,
    body: AdminGrantPlanInput,
    user: CurrentUser = Depends(_require_vault),
    db: AsyncClient = Depends(get_db),
):
    oid = str(owner_id)
    plan = resolve_plan(body.tier)
    now = datetime.now(timezone.utc)
    days = 365 if body.billing_cycle == "annual" else (90 if body.billing_cycle == "quarterly_annual" else 30)
    payload = {
        "owner_id": oid,
        "tier": plan["tier"],
        "status": body.status,
        "billing_cycle": body.billing_cycle,
        "seat_limit": plan["seat_limit"],
        "warehouse_limit": plan["warehouse_limit"],
        "labels_daily_limit": plan["labels_daily_limit"],
        "trial_uses_used": 0,
        "trial_uses_limit": 3 if body.tier == "free_trial" else 0,
        "restricted_portals": list(body.restricted_portals),
        "current_period_end": (now + timedelta(days=days)).isoformat(),
        "updated_at": now.isoformat(),
    }
    try:
        await db.table("owner_subscriptions").upsert(payload).execute()
    except APIError as e:
        if "restricted_portals" in str(e.message):
            payload.pop("restricted_portals", None)
            try:
                await db.table("owner_subscriptions").upsert(payload).execute()
            except APIError as e2:
                raise HTTPException(400, f"Could not grant subscription: {e2.message}")
        else:
            raise HTTPException(400, f"Could not grant subscription: {e.message}")
    invalidate_owner_cache(oid)
    return {"message": f"Updated {plan['name']} ({body.status}) for owner", "tier": plan["tier"]}


def _semver_tuple(v: str) -> tuple[int, ...]:
    parts = []
    for seg in (v or "0").lstrip("vV").split("."):
        digits = "".join(ch for ch in seg if ch.isdigit())
        parts.append(int(digits) if digits else 0)
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])


@public_router.get("/version")
async def check_app_version(
    current_version: str = "1.0.0",
    version_code: int = 1,
    platform: str = "android",
    db: AsyncClient = Depends(get_db),
):
    try:
        rows = (
            await db.table("app_releases")
            .select("*")
            .eq("is_active", True)
            .in_("platform", [platform, "all"])
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        ).data
    except APIError:
        rows = []

    if not rows:
        return {"update_available": False, "latest_version": current_version, "version_code": version_code}

    rel = rows[0]
    latest_ver = str(rel["version"])
    latest_code = int(rel.get("version_code") or 1)
    is_newer = _semver_tuple(latest_ver) > _semver_tuple(current_version) or latest_code > version_code
    return {
        "update_available": is_newer,
        "latest_version": latest_ver,
        "version_code": latest_code,
        "update_type": rel.get("update_type") or "ota",
        "bundle_url": rel.get("bundle_url"),
        "apk_url": rel.get("apk_url"),
        "sha256": rel.get("sha256"),
        "release_notes": rel.get("release_notes") or "",
        "force_update": bool(rel.get("force_update", False)),
    }


@router.get("/releases")
async def list_app_releases(
    user: CurrentUser = Depends(_require_vault),
    db: AsyncClient = Depends(get_db),
):
    try:
        rows = (await db.table("app_releases").select("*").order("created_at", desc=True).limit(25).execute()).data
        return {"releases": rows}
    except APIError as e:
        if "app_releases" in str(e.message):
            return {"releases": []}
        raise HTTPException(400, f"Could not load releases: {e.message}")


@router.post("/releases/upload-url")
async def create_release_upload_url(
    filename: str = "kargo-ota-bundle.zip",
    version: str = "1.0.1",
    user: CurrentUser = Depends(_require_vault),
    db: AsyncClient = Depends(get_db),
):
    bucket = "kargo-releases"
    try:
        buckets = await db.storage.list_buckets()
        if not any(getattr(b, "name", None) == bucket or getattr(b, "id", None) == bucket for b in (buckets or [])):
            await db.storage.create_bucket(bucket, options={"public": True})
    except Exception:
        pass

    safe_name = "".join(ch for ch in filename if ch.isalnum() or ch in "._-") or "release.zip"
    safe_ver = "".join(ch for ch in version if ch.isalnum() or ch in "._-") or "1.0.0"
    path = f"v{safe_ver}/{int(time.time())}_{safe_name}"
    try:
        signed = await db.storage.from_(bucket).create_signed_upload_url(path)
        pub_url = await db.storage.from_(bucket).get_public_url(path)
        return {
            "signed_url": signed.get("signed_url") or signed.get("signedUrl"),
            "token": signed.get("token"),
            "path": path,
            "public_url": pub_url,
        }
    except Exception as e:
        raise HTTPException(400, f"Could not prepare release upload: {e}")


@router.post("/releases")
async def publish_app_release(
    body: AppReleaseCreateInput,
    user: CurrentUser = Depends(_require_vault),
    db: AsyncClient = Depends(get_db),
):
    try:
        await db.table("app_releases").update({"is_active": False}).eq("platform", body.platform).eq("is_active", True).execute()
        row = (
            await db.table("app_releases")
            .insert({
                "platform": body.platform,
                "version": body.version.strip(),
                "version_code": body.version_code,
                "update_type": body.update_type,
                "bundle_url": body.bundle_url.strip() if body.bundle_url else None,
                "apk_url": body.apk_url.strip() if body.apk_url else None,
                "sha256": body.sha256.strip() if body.sha256 else None,
                "release_notes": body.release_notes.strip(),
                "force_update": body.force_update,
                "is_active": True,
            })
            .execute()
        ).data[0]
        return {"message": f"Published v{row['version']} ({row['update_type'].upper()})", "release": row}
    except APIError as e:
        raise HTTPException(400, f"Could not publish release (run migration 025 if table missing): {e.message}")


@router.post("/releases/{release_id}/activate")
async def activate_app_release(
    release_id: UUID,
    user: CurrentUser = Depends(_require_vault),
    db: AsyncClient = Depends(get_db),
):
    rid = str(release_id)
    found = (await db.table("app_releases").select("*").eq("id", rid).limit(1).execute()).data
    if not found:
        raise HTTPException(404, "Release not found")
    rel = found[0]
    await db.table("app_releases").update({"is_active": False}).eq("platform", rel["platform"]).eq("is_active", True).execute()
    await db.table("app_releases").update({"is_active": True}).eq("id", rid).execute()
    return {"message": f"Activated v{rel['version']} as live release"}
