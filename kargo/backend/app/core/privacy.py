import base64
from functools import lru_cache
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from .config import get_settings

ENC_PREFIX = "enc_v1:"


@lru_cache(maxsize=512)
def _owner_fernet(owner_id: str) -> Fernet:
    secret = get_settings().SUPABASE_JWT_SECRET.encode("utf-8")
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=owner_id.encode("utf-8"),
        info=b"kargo-tenant-pii-v1",
    )
    key = base64.urlsafe_b64encode(hkdf.derive(secret))
    return Fernet(key)


def encrypt_pii(owner_id: str, value: str | None) -> str | None:
    if value is None:
        return None
    text = str(value)
    if not text or text.startswith(ENC_PREFIX):
        return text
    token = _owner_fernet(str(owner_id)).encrypt(text.encode("utf-8")).decode("ascii")
    return f"{ENC_PREFIX}{token}"


def decrypt_pii(owner_id: str, value: str | None) -> str | None:
    if value is None:
        return None
    text = str(value)
    if not text.startswith(ENC_PREFIX):
        return text
    try:
        raw = _owner_fernet(str(owner_id)).decrypt(text[len(ENC_PREFIX):].encode("ascii"))
        return raw.decode("utf-8")
    except (InvalidToken, ValueError):
        return text
