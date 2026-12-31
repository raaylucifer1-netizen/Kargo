import time
from typing import Any

# Lightweight per-instance TTL cache (zero network/Redis overhead, safe under Vercel serverless)
_STORE: dict[str, tuple[float, Any]] = {}
_MAX_ENTRIES = 2048


def cache_get(key: str) -> Any | None:
    item = _STORE.get(key)
    if not item:
        return None
    exp, val = item
    if time.monotonic() > exp:
        _STORE.pop(key, None)
        return None
    return val


def cache_set(key: str, val: Any, ttl_seconds: float = 20.0) -> Any:
    if len(_STORE) >= _MAX_ENTRIES:
        now = time.monotonic()
        expired = [k for k, (exp, _) in _STORE.items() if now > exp]
        for k in expired:
            _STORE.pop(k, None)
        if len(_STORE) >= _MAX_ENTRIES:
            _STORE.clear()
    _STORE[key] = (time.monotonic() + ttl_seconds, val)
    return val


def cache_del_prefix(prefix: str) -> None:
    for k in [k for k in _STORE if k.startswith(prefix)]:
        _STORE.pop(k, None)


def invalidate_owner_cache(owner_id: str) -> None:
    oid = str(owner_id)
    for k in (f"sub:{oid}", f"codes:{oid}", f"wh:{oid}"):
        _STORE.pop(k, None)


def invalidate_profile_cache(user_id: str) -> None:
    _STORE.pop(f"prof:{user_id}", None)
