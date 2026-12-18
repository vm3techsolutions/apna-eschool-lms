"""Criterion (D-03/D-04): class assignment means available, not entitled. A school student
sees courses assigned to her class under 'assigned/available_to_buy' but cannot open locked
lesson content until she actually buys it.

The two seeded DPA school students (isha, dev.m) already own every course assigned to
Class 10 from seed time, so the 'assigned but unpurchased' state is reproduced here with a
fresh tscheck- fixture student self-registered into the same school/class via the Principal
approval flow (also exercises D-05's intended approval path).
"""
import time
import httpx
import pytest

API = "http://localhost:8001/api"
PRINCIPAL_LOGIN = {"identifier": "principal@dpa.edu.in", "password": "Demo@1234"}
DPA_SCHOOL_CODE = "AES10234"
CLASS10_ID = "5114ee48-5b36-4c35-9478-2ed16dcac0fa"
SECTION_B_ID = "86b27a76-7fbf-4bcf-a287-4b513c8d6695"  # Section B has no class teacher assigned


def _unique():
    return str(int(time.time() * 1000))


@pytest.fixture
def fixture_student():
    uniq = _unique()
    email = f"tscheck-classassign-{uniq}@example.com"
    mobile = f"9{uniq[-9:]}"
    with httpx.Client(base_url=API, timeout=30.0) as anon:
        reg = anon.post("/auth/register", json={
            "name": f"TEST_ClassAssign {uniq}", "email": email, "mobile": mobile,
            "password": "Demo@1234", "schoolCode": DPA_SCHOOL_CODE, "className": "Class 10",
        })
        assert reg.status_code == 200, reg.text
        assert reg.json()["status"] == "PENDING_APPROVAL"

    with httpx.Client(base_url=API, timeout=30.0) as principal:
        p = principal.post("/auth/login", json=PRINCIPAL_LOGIN)
        assert p.status_code == 200, p.text
        reqs = principal.get("/principal/requests", params={"status": "PENDING"}).json()
        match = [r for r in reqs if r["email"] == email]
        assert match, f"registration request for {email} not found in pending list"
        rq = match[0]
        dec = principal.post(f"/principal/requests/{rq['id']}/decision", json={
            "decision": "APPROVED", "classId": CLASS10_ID, "sectionId": SECTION_B_ID,
        })
        assert dec.status_code == 200, dec.text

    with httpx.Client(base_url=API, timeout=30.0) as student:
        r = student.post("/auth/login", json={"identifier": email, "password": "Demo@1234"})
        assert r.status_code == 200, r.text
        yield student


def test_assigned_course_is_available_but_not_entitled(fixture_student):
    c = fixture_student
    access = c.get("/student/access")
    assert access.status_code == 200, access.text
    data = access.json()

    assert len(data["assigned"]) >= 1, "expected at least one school-assigned course available to buy"
    assigned_course = data["assigned"][0]
    assert assigned_course["status"] == "available_to_buy"

    enrolled_ids = {e["id"] for e in data["enrolled"] if e["status"] == "active"}
    assert assigned_course["id"] not in enrolled_ids

    learn = c.get(f"/student/courses/{assigned_course['id']}/learn")
    assert learn.status_code == 200, learn.text
    ldata = learn.json()
    assert ldata["enrolled"] is False, "class-assigned course must not be auto-entitled"

    chapters = ldata["course"]["chapters"]
    locked_topics = [t for ch in chapters for t in ch["topics"] if not t["isFreePreview"]]
    assert locked_topics, "expected at least one non-preview (locked) topic to assert against"
    for t in locked_topics:
        assert t["locked"] is True
        for res in t["resources"]:
            assert "url" not in res and "embedUrl" not in res, "locked resource leaked playable content url"
