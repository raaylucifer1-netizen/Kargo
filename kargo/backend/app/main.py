from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .core.config import get_settings
from .modules.shared import admin, auth, categories, hrms, materials, payments, reports
from .modules.warehouse import inward, stock, transfers

app = FastAPI(title="KARGO Warehouse API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_list,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$|^capacitor://localhost$|^tauri://localhost$",
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Admin-Vault-Token"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=()"
    if request.url.path.startswith("/api/auth/"):
        response.headers["Cache-Control"] = "no-store"
    return response

# Module B: add its routers to this tuple
for module in (admin, auth, categories, hrms, inward, materials, payments, stock, reports, transfers):
    app.include_router(module.router)
app.include_router(admin.public_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
