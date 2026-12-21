"""Criterion: Dependent Board -> Medium -> Class selection, enforced in the backend.

Seeded maps: CBSE<->English/Hindi (1-12), ICSE<->English (1-10), Maharashtra State Board<->English/Marathi (1-12).
POST /api/admin/courses must reject ICSE+Hindi and ICSE+English+class12 with 422.
"""
import httpx
import pytest

API = "http://localhost:8001/api"
ADMIN_LOGIN = {"email": "superadmin@apnaeschool.com", "password": "Demo@1234"}

VALID_DETAILS = {
    "description": "A tscheck fixture course used to validate board/medium/class combinations end to end.",
    "thumbnail": None, "thumbnailAssetId": None, "educatorName": "", "educatorBio": "",
    "listPrice": 999, "offerPrice": 999, "isFree": False, "gstMode": "INCLUDED",
    "validityDays": 365, "validUntil": None, "visibility": "GLOBAL", "completionThreshold": 90,
}


@pytest.fixture
def admin_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/admin/login", json=ADMIN_LOGIN)
        assert r.status_code == 200, r.text
        otp = r.json()["devOtp"]
        v = c.post("/auth/admin/verify-otp", json={"challengeId": r.json()["challengeId"], "code": otp})
        assert v.status_code == 200, v.text
        yield c


def _attempt(c, title, board, medium, classes):
    body = {
        "details": {**VALID_DETAILS, "title": title, "board": board, "medium": medium, "classes": classes},
        "subjects": [{"name": "General"}],
    }
    return c.post("/admin/courses", json=body)


def test_icse_hindi_rejected(admin_client):
    r = _attempt(admin_client, "tscheck-board-icse-hindi", "ICSE", "Hindi", [9])
    assert r.status_code == 422, r.text
    assert "errors" in r.json() or "detail" in r.json()


def test_icse_english_class12_rejected(admin_client):
    r = _attempt(admin_client, "tscheck-board-icse-class12", "ICSE", "English", [12])
    assert r.status_code == 422, r.text


def test_icse_english_class9_accepted_then_cleanup(admin_client):
    r = _attempt(admin_client, "tscheck-board-icse-ok", "ICSE", "English", [9])
    assert r.status_code == 201, r.text
    course_id = r.json()["id"]
    got = admin_client.get(f"/admin/courses/{course_id}")
    assert got.status_code == 200
    assert got.json()["live"]["details"]["board"] == "ICSE"
    assert got.json()["live"]["details"]["medium"] == "English"
    assert got.json()["live"]["details"]["classes"] == [9]
