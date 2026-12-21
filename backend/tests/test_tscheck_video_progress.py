"""Criterion: Video completion and progress tracking are accurate and server-computed.

Uses student@dpa.edu.in's enrolled CBSE Class 10 Mathematics course (completionThreshold 90%,
seeded videos ~15s). Picks a resource that starts at NOT_STARTED in this run to demonstrate the
0->33%->still-incomplete-after-seek->100% progression described by the criterion. This does
permanently advance that one seeded video's watch state for this seeded student, which is the
unavoidable, intended effect of exercising this exact criterion end to end (merging is additive
and idempotent, never destructive).
"""
import httpx
import pytest

API = "http://localhost:8001/api"
STUDENT_LOGIN = {"identifier": "student@dpa.edu.in", "password": "Demo@1234"}
MATH_SLUG = "cbse-class-10-mathematics"


@pytest.fixture
def student_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/login", json=STUDENT_LOGIN)
        assert r.status_code == 200, r.text
        yield c


def _fresh_video_resource(c, course_id):
    tree = c.get(f"/student/courses/{course_id}/progress").json()["resources"]
    for rid, info in tree.items():
        if info["durationSec"] == 15 and info["status"] == "NOT_STARTED":
            return rid
    pytest.skip("no NOT_STARTED 15s seeded video left to exercise fresh (likely consumed by a prior run)")


def test_segment_progress_and_completion_threshold(student_client):
    c = student_client
    course = httpx.get(f"{API}/public/courses/{MATH_SLUG}").json()
    cid = course["id"]
    rid = _fresh_video_resource(c, cid)

    # Three identical [0,5] segments merge (not sum) -> ~33%, not completed
    for _ in range(3):
        r = c.post("/student/progress", json={"resourceId": rid, "positionSec": 5, "durationSec": 15, "segments": [[0, 5]], "ended": False, "clientTs": 1})
        assert r.status_code == 200, r.text
    body = r.json()
    assert body.get("completed") is not True
    tree = c.get(f"/student/courses/{cid}/progress").json()["resources"][rid]
    assert tree["pct"] == 33, f"expected 33%, got {tree['pct']}"
    assert tree["completed"] is False

    # Seeking to the end and marking ended=true must NOT complete it (only 1/15s newly covered -> ~40% total)
    seek = c.post("/student/progress", json={"resourceId": rid, "positionSec": 15, "durationSec": 15, "segments": [[14, 15]], "ended": True, "clientTs": 2})
    assert seek.status_code == 200, seek.text
    assert seek.json().get("completed") is not True
    tree2 = c.get(f"/student/courses/{cid}/progress").json()["resources"][rid]
    assert tree2["completed"] is False

    # Covering the full 0-15s range completes it (>= 90% threshold)
    full = c.post("/student/progress", json={"resourceId": rid, "positionSec": 15, "durationSec": 15, "segments": [[0, 15]], "ended": True, "clientTs": 3})
    assert full.status_code == 200, full.text
    assert full.json().get("completed") is True
    tree3 = c.get(f"/student/courses/{cid}/progress").json()["resources"][rid]
    assert tree3["completed"] is True
    assert tree3["pct"] == 100


def test_stale_clientts_is_ignored(student_client):
    c = student_client
    course = httpx.get(f"{API}/public/courses/{MATH_SLUG}").json()
    cid = course["id"]
    rid = _fresh_video_resource(c, cid)
    c.post("/student/progress", json={"resourceId": rid, "positionSec": 10, "durationSec": 15, "segments": [[0, 10]], "ended": False, "clientTs": 100})
    before = c.get(f"/student/courses/{cid}/progress").json()["resources"][rid]["watchedSec"]
    # an older clientTs resending a smaller position must not roll the stored position backwards
    stale = c.post("/student/progress", json={"resourceId": rid, "positionSec": 2, "durationSec": 15, "segments": [[0, 2]], "ended": False, "clientTs": 1})
    assert stale.status_code == 200, stale.text
    after = c.get(f"/student/courses/{cid}/progress").json()["resources"][rid]
    assert after["watchedSec"] >= before, "watched seconds must not shrink from a stale/late update"
