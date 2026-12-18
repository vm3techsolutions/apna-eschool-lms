"""Criterion: Tenant isolation + RBAC.
- principal@stxavier.edu.in cannot read DPA students (scoped query -> 404, never another
  school's data).
- A student calling /api/admin/* gets 401/403.
- A teacher calling /api/principal/* gets 401/403.
"""
import httpx
import pytest

API = "http://localhost:8001/api"
STX_PRINCIPAL = {"identifier": "principal@stxavier.edu.in", "password": "Demo@1234"}
DPA_TEACHER = {"identifier": "teacher@dpa.edu.in", "password": "Demo@1234"}
DPA_STUDENT = {"identifier": "isha@dpa.edu.in", "password": "Demo@1234"}


def _logged_in(login):
    c = httpx.Client(base_url=API, timeout=30.0)
    r = c.post("/auth/login", json=login)
    assert r.status_code == 200, r.text
    return c


def test_principal_cannot_read_other_school_student():
    stx = _logged_in(STX_PRINCIPAL)
    dpa = _logged_in(DPA_STUDENT)
    try:
        me = dpa.get("/auth/me").json()["user"]
        isha_id = me["id"]

        # DPA student is not in St. Xavier's tenant scope -> not found
        r = stx.get(f"/principal/students/{isha_id}")
        assert r.status_code in (404, 403), f"expected tenant-scoped rejection, got {r.status_code}: {r.text}"

        # St. Xavier's own student roster must not include the DPA student id
        roster = stx.get("/principal/students")
        if roster.status_code == 200:
            ids = {s.get("id") for s in roster.json()} if isinstance(roster.json(), list) else set()
            assert isha_id not in ids
    finally:
        stx.close()
        dpa.close()


def test_student_cannot_access_admin_api():
    c = _logged_in(DPA_STUDENT)
    try:
        r = c.get("/admin/dashboard")
        assert r.status_code in (401, 403), f"expected rejection, got {r.status_code}: {r.text}"
    finally:
        c.close()


def test_teacher_cannot_access_principal_api():
    c = _logged_in(DPA_TEACHER)
    try:
        r = c.get("/principal/dashboard")
        assert r.status_code in (401, 403), f"expected rejection, got {r.status_code}: {r.text}"
    finally:
        c.close()


def test_unauthenticated_cannot_access_admin_api():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.get("/admin/dashboard")
        assert r.status_code in (401, 403), f"expected rejection, got {r.status_code}: {r.text}"
