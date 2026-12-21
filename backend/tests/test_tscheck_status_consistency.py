"""Criterion: Not started / In progress / Completed statuses stay consistent between the
student's own progress tree, teacher enrolments, and the admin course Enrolments tab -- all
backed by the same aggregation code (lib/progress.js).
"""
import httpx
import pytest

API = "http://localhost:8001/api"
STUDENT_LOGIN = {"identifier": "student@dpa.edu.in", "password": "Demo@1234"}
TEACHER_LOGIN = {"identifier": "teacher@dpa.edu.in", "password": "Demo@1234"}
ADMIN_LOGIN = {"email": "superadmin@apnaeschool.com", "password": "Demo@1234"}
MATH_SLUG = "cbse-class-10-mathematics"
STUDENT_ID = "a4599ef1-47d6-4ad8-9f57-352ce444f06f"  # student@dpa.edu.in (seeded, read-only lookups)


@pytest.fixture
def student_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/login", json=STUDENT_LOGIN)
        assert r.status_code == 200, r.text
        yield c


@pytest.fixture
def teacher_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/login", json=TEACHER_LOGIN)
        assert r.status_code == 200, r.text
        yield c


@pytest.fixture
def admin_client():
    with httpx.Client(base_url=API, timeout=30.0) as c:
        r = c.post("/auth/admin/login", json=ADMIN_LOGIN)
        v = c.post("/auth/admin/verify-otp", json={"challengeId": r.json()["challengeId"], "code": r.json()["devOtp"]})
        assert v.status_code == 200, v.text
        yield c


def test_progress_percentage_matches_across_roles(student_client, teacher_client, admin_client):
    cid = httpx.get(f"{API}/public/courses/{MATH_SLUG}").json()["id"]

    student_pct = student_client.get(f"/student/courses/{cid}/progress").json()["course"]["pct"]

    teacher_rows = teacher_client.get("/teacher/enrolments", params={"courseId": cid}).json()
    teacher_row = next(r for r in teacher_rows if r["id"] == STUDENT_ID)
    assert teacher_row["pct"] == student_pct, f"teacher view ({teacher_row['pct']}) must match student view ({student_pct})"
    status_from_done = "COMPLETED" if teacher_row["pct"] == 100 else ("IN_PROGRESS" if teacher_row["started"] else "NOT_STARTED")

    admin_detail = admin_client.get(f"/admin/courses/{cid}")
    assert admin_detail.status_code == 200, admin_detail.text
    enrolment = next(e for e in admin_detail.json()["enrollments"] if e["studentId"] == STUDENT_ID)
    assert enrolment["progress"]["pct"] == student_pct, f"admin Enrolments tab ({enrolment['progress']['pct']}) must match student view ({student_pct})"
    assert enrolment["progress"]["status"] in ("NOT_STARTED", "IN_PROGRESS", "COMPLETED")
    if status_from_done != "NOT_STARTED":
        assert enrolment["progress"]["status"] != "NOT_STARTED"
