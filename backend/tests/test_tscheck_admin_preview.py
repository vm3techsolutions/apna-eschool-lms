"""Criterion: Admin preview of the full student experience (live and draft source), with
nothing recorded as progress.
"""
import httpx
import pytest

API = "http://localhost:8001/api"
ADMIN_LOGIN = {"email": "superadmin@apnaeschool.com", "password": "Demo@1234"}
SLUG = "cbse-class-10-science"


@pytest.fixture
def admin_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/admin/login", json=ADMIN_LOGIN)
        v = c.post("/auth/admin/verify-otp", json={"challengeId": r.json()["challengeId"], "code": r.json()["devOtp"]})
        assert v.status_code == 200, v.text
        yield c


def _course_id(c):
    rows = c.get("/admin/courses").json()
    return next(r for r in rows if r["slug"] == SLUG)["id"]


def test_preview_live_matches_public_course(admin_client):
    c = admin_client
    cid = _course_id(c)
    preview = c.get(f"/admin/courses/{cid}/preview", params={"source": "live"})
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["source"] == "live"
    course = body["course"]
    assert course["title"] == "CBSE Class 10 Science"
    assert course["offerPrice"] > 0
    assert len(course["subjects"]) >= 1
    assert len(course["chapters"]) >= 1
    # First chapter's first topic should carry at least one resource for the player to show
    first_topic = course["chapters"][0]["topics"][0]
    assert len(first_topic["resources"]) >= 1


def test_preview_draft_source_falls_back_to_live_without_pending_changes(admin_client):
    c = admin_client
    cid = _course_id(c)
    detail = c.get(f"/admin/courses/{cid}")
    if detail.json()["draft"] is not None:
        pytest.skip("course currently has pending updates from another test run; source=draft would legitimately differ")
    preview = c.get(f"/admin/courses/{cid}/preview", params={"source": "draft"})
    assert preview.status_code == 200, preview.text
    # no pending draft -> server falls back to the live doc
    assert preview.json()["source"] == "live"
