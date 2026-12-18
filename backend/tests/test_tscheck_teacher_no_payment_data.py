"""Criterion (D-02): Teacher sees nothing payment-based. /api/teacher/* responses must not
contain price, amount, invoice, paid or revenue fields anywhere in their JSON payloads.
"""
import httpx
import pytest

API = "http://localhost:8001/api"
TEACHER_LOGIN = {"identifier": "teacher@dpa.edu.in", "password": "Demo@1234"}
FORBIDDEN_KEYS = {"price", "listprice", "offerprice", "amount", "invoice", "invoiceno", "paid", "revenue"}


@pytest.fixture
def teacher_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/login", json=TEACHER_LOGIN)
        assert r.status_code == 200, r.text
        yield c


def _walk_keys(obj, found):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.lower() in FORBIDDEN_KEYS:
                found.append(k)
            _walk_keys(v, found)
    elif isinstance(obj, list):
        for v in obj:
            _walk_keys(v, found)


def test_teacher_endpoints_contain_no_payment_fields(teacher_client):
    c = teacher_client
    endpoints = ["/teacher/dashboard", "/teacher/classes", "/teacher/students", "/teacher/courses"]
    all_found = {}
    for ep in endpoints:
        r = c.get(ep)
        assert r.status_code == 200, f"{ep} -> {r.status_code}: {r.text}"
        found = []
        _walk_keys(r.json(), found)
        if found:
            all_found[ep] = found
    assert not all_found, f"payment-related fields leaked to teacher: {all_found}"

    # Drill into a specific course detail as well (if any course available)
    courses = c.get("/teacher/courses").json()
    if courses:
        detail = c.get(f"/teacher/courses/{courses[0]['id']}")
        assert detail.status_code == 200, detail.text
        found = []
        _walk_keys(detail.json(), found)
        assert not found, f"payment-related fields leaked to teacher course detail: {found}"
