import asyncio
import base64
import hashlib
import hmac
import json
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from postgrest.exceptions import APIError
from supabase import AsyncClient

from ...core.config import get_settings
from ...core.database import get_db
from ...core.plans import quarterly_breakdown, resolve_plan
from ...core.security import CurrentUser, require_roles
from ...schemas.wms import PaymentOrderCreateInput, PaymentVerifyInput

router = APIRouter(prefix="/api/payments", tags=["payments"])
owners = require_roles(["owner"])


def _create_razorpay_order(key_id: str, key_secret: str, amount_paise: int, receipt: str) -> dict:
    auth = base64.b64encode(f"{key_id}:{key_secret}".encode()).decode()
    req = urllib.request.Request(
        "https://api.razorpay.com/v1/orders",
        data=json.dumps({"amount": amount_paise, "currency": "INR", "receipt": receipt}).encode(),
        headers={"Authorization": f"Basic {auth}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode())


@router.post("/create-order", status_code=201)
async def create_payment_order(body: PaymentOrderCreateInput,
                               user: CurrentUser = Depends(owners),
                               db: AsyncClient = Depends(get_db)):
    oid = str(user.owner_id or user.id)
    plan = resolve_plan(body.tier)
    if body.billing_cycle == "annual":
        amount_inr = plan["price_annual"]
    elif body.billing_cycle == "quarterly_annual":
        sub_res = (await db.table("owner_subscriptions").select("tier,billing_cycle,installment_stage,amount_remaining_inr").eq("owner_id", oid).limit(1).execute()).data
        cur = sub_res[0] if sub_res else {}
        qb = quarterly_breakdown(plan["price_annual"])
        if cur.get("tier") == body.tier and cur.get("billing_cycle") == "quarterly_annual" and float(cur.get("amount_remaining_inr") or 0) > 0:
            stage = int(cur.get("installment_stage") or 1)
            amount_inr = qb["q2"] if stage == 1 else qb["q3"]
        else:
            amount_inr = qb["q1"]
    else:
        amount_inr = plan["price_monthly"]
    amount_paise = int(amount_inr) * 100
    receipt = f"kargo_{oid[:8]}_{uuid4().hex[:8]}"

    s = get_settings()
    if s.RAZORPAY_KEY_ID and s.RAZORPAY_KEY_SECRET:
        try:
            rzp = await asyncio.to_thread(
                _create_razorpay_order, s.RAZORPAY_KEY_ID, s.RAZORPAY_KEY_SECRET, amount_paise, receipt
            )
            order_id = rzp["id"]
            mode = "razorpay"
        except Exception as e:
            raise HTTPException(502, f"Payment gateway error: {e}")
    else:
        order_id = f"test_order_{uuid4().hex[:14]}"
        mode = "test"

    try:
        await db.table("payment_orders").insert({
            "owner_id": oid,
            "tier": body.tier,
            "billing_cycle": body.billing_cycle,
            "amount_paise": amount_paise,
            "currency": "INR",
            "provider": "razorpay" if mode == "razorpay" else "test_sandbox",
            "provider_order_id": order_id,
            "status": "created",
        }).execute()
    except APIError as e:
        raise HTTPException(400, f"Could not save payment order: {e.message}")

    return {
        "mode": mode,
        "key_id": s.RAZORPAY_KEY_ID if mode == "razorpay" else "rzp_test_sandbox",
        "order_id": order_id,
        "amount": amount_paise,
        "amount_inr": amount_inr,
        "currency": "INR",
        "tier": body.tier,
        "tier_name": plan["name"],
        "billing_cycle": body.billing_cycle,
    }


@router.post("/verify")
async def verify_payment(body: PaymentVerifyInput,
                         user: CurrentUser = Depends(owners),
                         db: AsyncClient = Depends(get_db)):
    oid = str(user.owner_id or user.id)
    res = (await db.table("payment_orders")
           .select("*")
           .eq("provider_order_id", body.order_id)
           .eq("owner_id", oid)
           .limit(1).execute()).data
    if not res:
        raise HTTPException(404, "Payment order not found")
    order = res[0]
    if order["status"] == "paid":
        return {"message": "Already verified", "tier": order["tier"]}

    s = get_settings()
    if order["provider"] == "razorpay":
        if not (body.payment_id and body.signature and s.RAZORPAY_KEY_SECRET):
            raise HTTPException(400, "Missing Razorpay payment signature")
        expected = hmac.new(
            s.RAZORPAY_KEY_SECRET.encode(),
            f"{body.order_id}|{body.payment_id}".encode(),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, body.signature):
            await db.table("payment_orders").update({"status": "failed"}).eq("id", order["id"]).execute()
            raise HTTPException(400, "Invalid payment signature")
        pay_id = body.payment_id
    else:
        pay_id = body.payment_id or f"test_pay_{uuid4().hex[:12]}"

    now = datetime.now(timezone.utc)
    plan = resolve_plan(order["tier"])
    paid_inr = round(float(order["amount_paise"]) / 100.0, 2)

    if order["billing_cycle"] == "quarterly_annual":
        qb = quarterly_breakdown(plan["price_annual"])
        sub_res = (await db.table("owner_subscriptions").select("*").eq("owner_id", oid).limit(1).execute()).data
        cur = sub_res[0] if sub_res else {}
        if cur.get("tier") == order["tier"] and cur.get("billing_cycle") == "quarterly_annual" and float(cur.get("amount_remaining_inr") or 0) > 0:
            prev_paid = float(cur.get("amount_paid_inr") or 0)
            prev_stage = int(cur.get("installment_stage") or 1)
            next_stage = min(3, prev_stage + 1)
            total_paid = round(prev_paid + paid_inr, 2)
            remaining = round(max(0.0, float(qb["annual_total"]) - total_paid), 2)
            days = 90 if remaining > 0 else 185
            next_due = (now + timedelta(days=90)).isoformat() if remaining > 0 else None
            period_end = (now + timedelta(days=days)).isoformat()
        else:
            next_stage = 1
            total_paid = paid_inr
            remaining = round(max(0.0, float(qb["annual_total"]) - total_paid), 2)
            next_due = (now + timedelta(days=90)).isoformat()
            period_end = (now + timedelta(days=90)).isoformat()
    else:
        days = 365 if order["billing_cycle"] == "annual" else 30
        period_end = (now + timedelta(days=days)).isoformat()
        next_stage = 1
        total_paid = paid_inr
        remaining = 0.0
        next_due = None

    await db.table("payment_orders").update({
        "status": "paid",
        "provider_payment_id": pay_id,
        "paid_at": now.isoformat(),
    }).eq("id", order["id"]).execute()

    await db.table("owner_subscriptions").upsert({
        "owner_id": oid,
        "tier": plan["tier"],
        "status": "active",
        "billing_cycle": order["billing_cycle"],
        "installment_stage": next_stage,
        "amount_paid_inr": total_paid,
        "amount_remaining_inr": remaining,
        "next_due_at": next_due,
        "seat_limit": plan["seat_limit"],
        "warehouse_limit": plan["warehouse_limit"],
        "labels_daily_limit": plan["labels_daily_limit"],
        "trial_uses_used": 0,
        "trial_uses_limit": None,
        "current_period_end": period_end,
        "updated_at": now.isoformat(),
    }).execute()

    return {
        "message": f"Payment successful! Activated {plan['name']}.",
        "tier": plan["tier"],
        "current_period_end": period_end,
    }


@router.get("/history")
async def payment_history(user: CurrentUser = Depends(owners), db: AsyncClient = Depends(get_db)):
    oid = str(user.owner_id or user.id)
    return (await db.table("payment_orders")
            .select("*")
            .eq("owner_id", oid)
            .order("created_at", desc=True).limit(20).execute()).data
