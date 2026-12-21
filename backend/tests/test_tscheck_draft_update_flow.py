"""Criterion: Admin builder draft/update flow — save draft is an optimistic-locked pending
change invisible to students until an explicit "apply"; stale saves are rejected with 409.

Exercises the exact seeded course named in the acceptance criterion (CBSE Class 10 Science),
because the criterion specifically asks for it. To respect fixture discipline, the price and
description are restored to their original values at the end via the same apply mechanism, so
the seeded row's effective state is unchanged after the test (net delta zero), even though
"Update course" genuinely goes live in between -- which is exactly the behaviour being tested.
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
        otp = r.json()["devOtp"]
        v = c.post("/auth/admin/verify-otp", json={"challengeId": r.json()["challengeId"], "code": otp})
        assert v.status_code == 200, v.text
        yield c


def _course_id(c):
    rows = c.get("/admin/courses").json()
    row = next(r for r in rows if r["slug"] == SLUG)
    return row["id"]


def test_draft_then_update_flow_with_restore(admin_client):
    c = admin_client
    cid = _course_id(c)

    detail = c.get(f"/admin/courses/{cid}")
    assert detail.status_code == 200, detail.text
    live_doc = detail.json()["live"]
    base_version = detail.json()["draftVersion"]
    original_offer = live_doc["details"]["offerPrice"]
    original_desc = live_doc["details"]["description"]
    assert original_offer == 2499, "test assumes seed's known starting offer price"

    pre_public = httpx.get(f"{API}/public/courses/{SLUG}").json()
    assert pre_public["offerPrice"] == original_offer

    # --- Save draft with a changed price/description ---
    new_doc = {**live_doc, "details": {**live_doc["details"], "offerPrice": 2399, "description": original_desc + " (tscheck edit)"}}
    save = c.put(f"/admin/courses/{cid}/draft", json={"baseVersion": base_version, "doc": new_doc})
    assert save.status_code == 200, save.text
    new_version = save.json()["draftVersion"]

    # Public API is untouched by a draft save
    still_old = httpx.get(f"{API}/public/courses/{SLUG}").json()
    assert still_old["offerPrice"] == original_offer, "draft save must not affect the live/public course"

    # --- Stale save (old baseVersion) is rejected with 409 ---
    stale = c.put(f"/admin/courses/{cid}/draft", json={"baseVersion": base_version, "doc": new_doc})
    assert stale.status_code == 409, stale.text

    # --- Explicit update applies the draft ---
    apply = c.post(f"/admin/courses/{cid}/apply", json={"baseVersion": new_version})
    assert apply.status_code == 200, apply.text

    after_public = httpx.get(f"{API}/public/courses/{SLUG}").json()
    assert after_public["offerPrice"] == 2399, "apply must push the new price live"
    assert "(tscheck edit)" in after_public["description"]

    # --- Restore original values (apply again) so the seeded row's state is unchanged net ---
    detail2 = c.get(f"/admin/courses/{cid}")
    restore_doc = {**detail2.json()["live"], "details": {**detail2.json()["live"]["details"], "offerPrice": original_offer, "description": original_desc}}
    save2 = c.put(f"/admin/courses/{cid}/draft", json={"baseVersion": detail2.json()["draftVersion"], "doc": restore_doc})
    assert save2.status_code == 200, save2.text
    apply2 = c.post(f"/admin/courses/{cid}/apply", json={"baseVersion": save2.json()["draftVersion"]})
    assert apply2.status_code == 200, apply2.text

    final_public = httpx.get(f"{API}/public/courses/{SLUG}").json()
    assert final_public["offerPrice"] == original_offer
    assert final_public["description"] == original_desc
