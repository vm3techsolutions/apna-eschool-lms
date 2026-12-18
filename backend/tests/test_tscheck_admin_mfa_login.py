"""Criterion: Admin MFA login and console — step1 (password) issues a dev OTP challenge,
step2 (OTP) issues a session, and /api/admin/dashboard renders KPIs.
"""
import httpx
import pytest

API = "http://localhost:8001/api"
ADMIN_EMAIL = "superadmin@apnaeschool.com"
ADMIN_PASSWORD = "Demo@1234"


def test_admin_mfa_login_and_dashboard():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        step1 = c.post("/auth/admin/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert step1.status_code == 200, step1.text
        data = step1.json()
        assert data["mfaRequired"] is True
        assert data.get("devOtp"), "dev OTP must be exposed on screen/response in dev/simulated mode"
        challenge_id = data["challengeId"]
        otp = data["devOtp"]

        step2 = c.post("/auth/admin/verify-otp", json={"challengeId": challenge_id, "code": otp})
        assert step2.status_code == 200, step2.text
        assert step2.json()["user"]["role"] == "ADMIN"

        dash = c.get("/admin/dashboard")
        assert dash.status_code == 200, dash.text
        kpis = dash.json()
        assert isinstance(kpis, dict) and kpis, "admin dashboard returned empty payload"


def test_admin_wrong_otp_rejected():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        step1 = c.post("/auth/admin/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert step1.status_code == 200, step1.text
        challenge_id = step1.json()["challengeId"]

        bad = c.post("/auth/admin/verify-otp", json={"challengeId": challenge_id, "code": "000000"})
        assert bad.status_code == 401, f"expected rejection for wrong OTP, got {bad.status_code}: {bad.text}"
