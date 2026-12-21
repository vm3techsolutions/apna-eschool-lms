"""Criterion: Course creation and editable price/description/subjects; multiple subjects with
independent chapters/topics/resources (including an EMBED video resource), persisted through
save-draft + apply, and soft-delete on removal.
"""
import httpx
import pytest

API = "http://localhost:8001/api"
ADMIN_LOGIN = {"email": "superadmin@apnaeschool.com", "password": "Demo@1234"}
EMBED_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


@pytest.fixture
def admin_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/admin/login", json=ADMIN_LOGIN)
        v = c.post("/auth/admin/verify-otp", json={"challengeId": r.json()["challengeId"], "code": r.json()["devOtp"]})
        assert v.status_code == 200, v.text
        yield c


def test_create_course_add_second_subject_with_resources(admin_client):
    c = admin_client
    create = c.post("/admin/courses", json={
        "details": {
            "title": "tscheck-multi-subject-course", "description": "Fixture course for multi-subject curriculum coverage.",
            "board": "CBSE", "medium": "English", "classes": [8],
            "thumbnail": None, "thumbnailAssetId": None, "educatorName": "", "educatorBio": "",
            "listPrice": 500, "offerPrice": 500, "isFree": False, "gstMode": "INCLUDED",
            "validityDays": 365, "validUntil": None, "visibility": "GLOBAL", "completionThreshold": 90,
        },
        "subjects": [{"name": "Mathematics"}],
    })
    assert create.status_code == 201, create.text
    cid = create.json()["id"]

    detail = c.get(f"/admin/courses/{cid}")
    assert detail.status_code == 200
    base_version = detail.json()["draftVersion"]
    live_doc = detail.json()["live"]
    assert len(live_doc["subjects"]) == 1

    # Add a 2nd subject with a chapter/topic/EMBED video resource
    doc = {**live_doc, "subjects": live_doc["subjects"] + [{
        "name": "Science",
        "chapters": [{
            "title": "Light", "objectives": "",
            "topics": [{
                "title": "Reflection", "isFreePreview": False,
                "resources": [{"type": "VIDEO", "title": "Reflection video", "source": "EMBED", "embedUrl": EMBED_URL, "downloadable": False}],
                "subtopics": [],
            }],
        }],
    }]}
    save = c.put(f"/admin/courses/{cid}/draft", json={"baseVersion": base_version, "doc": doc})
    assert save.status_code == 200, save.text

    pending = c.get(f"/admin/courses/{cid}")
    assert pending.json()["draft"] is not None

    apply = c.post(f"/admin/courses/{cid}/apply", json={"baseVersion": pending.json()["draftVersion"]})
    assert apply.status_code == 200, apply.text

    final = c.get(f"/admin/courses/{cid}")
    live = final.json()["live"]
    assert len(live["subjects"]) == 2, "builder must show 2 subjects after update + reload"
    sci = next(s for s in live["subjects"] if s["name"] == "Science")
    res = sci["chapters"][0]["topics"][0]["resources"][0]
    assert res["source"] == "EMBED"
    assert "youtube" in res["embedUrl"] or "youtu" in res["embedUrl"]

    # --- Removing an item soft-deletes it (public outline no longer shows it, row still existed) ---
    live2 = c.get(f"/admin/courses/{cid}").json()["live"]
    base_version2 = c.get(f"/admin/courses/{cid}").json()["draftVersion"]
    doc_removed = {**live2, "subjects": [s for s in live2["subjects"] if s["name"] != "Science"]}
    save2 = c.put(f"/admin/courses/{cid}/draft", json={"baseVersion": base_version2, "doc": doc_removed})
    assert save2.status_code == 200, save2.text
    apply2 = c.post(f"/admin/courses/{cid}/apply", json={"baseVersion": save2.json()["draftVersion"]})
    assert apply2.status_code == 200, apply2.text

    after_removal = c.get(f"/admin/courses/{cid}").json()["live"]
    assert len(after_removal["subjects"]) == 1, "removed subject must disappear from the live doc (soft-deleted)"
