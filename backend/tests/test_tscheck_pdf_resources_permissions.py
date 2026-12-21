"""Criterion: PDF viewer and downloads with separate permissions.

Seed: first topic's Notes (CBSE Class 10 Mathematics) are downloadable; the second topic's Notes
are view-only. Entitled viewing is always allowed; download requires Resource.downloadable.
A non-enrolled student gets 403 on a non-free-preview PDF.
"""
import random
import string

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


def _pdf_resources(c, course_id):
    learn = c.get(f"/student/courses/{course_id}/learn").json()["course"]
    downloadable, view_only = None, None
    for ch in learn["chapters"]:
        for t in ch["topics"]:
            for res in t["resources"]:
                if res["type"] == "PDF":
                    if res["downloadable"] and downloadable is None:
                        downloadable = res["id"]
                    if not res["downloadable"] and view_only is None:
                        view_only = res["id"]
    return downloadable, view_only


def test_downloadable_vs_view_only_pdf_permissions(student_client):
    c = student_client
    cid = httpx.get(f"{API}/public/courses/{MATH_SLUG}").json()["id"]
    downloadable_id, view_only_id = _pdf_resources(c, cid)
    assert downloadable_id, "seed must provide a downloadable PDF resource"
    assert view_only_id, "seed must provide a view-only PDF resource"

    view_dl = c.get(f"/student/resources/{downloadable_id}/file")
    assert view_dl.status_code == 200
    assert view_dl.headers["content-type"].startswith("application/pdf")
    assert view_dl.content[:4] == b"%PDF"

    dl = c.get(f"/student/resources/{downloadable_id}/file", params={"download": 1})
    assert dl.status_code == 200, dl.text
    assert "attachment" in dl.headers.get("content-disposition", "").lower()
    assert dl.content[:4] == b"%PDF"

    view_vo = c.get(f"/student/resources/{view_only_id}/file")
    assert view_vo.status_code == 200, "viewing is always allowed with access"

    dl_vo = c.get(f"/student/resources/{view_only_id}/file", params={"download": 1})
    assert dl_vo.status_code == 403, dl_vo.text


def test_non_enrolled_student_gets_403_on_non_free_preview_pdf():
    suffix = "".join(random.choices(string.digits, k=6))
    with httpx.Client(base_url=API, timeout=30.0) as anon:
        reg = anon.post("/auth/register", json={
            "name": f"TEST_tscheck pdf perms {suffix}", "email": f"tscheck-pdfperm-{suffix}@example.com",
            "mobile": f"9{suffix}001", "password": "Demo@1234",
        })
        assert reg.status_code == 200, reg.text

        cid = httpx.get(f"{API}/public/courses/{MATH_SLUG}").json()["id"]
        learn = anon.get(f"/student/courses/{cid}/learn").json()
        assert learn["enrolled"] is False
        course = learn["course"]
        non_free_pdf = None
        for ch in course["chapters"]:
            for t in ch["topics"]:
                if t["isFreePreview"]:
                    continue
                for res in t["resources"]:
                    if res["type"] == "PDF":
                        non_free_pdf = res["id"]
        assert non_free_pdf, "seed must provide a non-free-preview PDF to test lockout"
        r = anon.get(f"/student/resources/{non_free_pdf}/file")
        assert r.status_code == 403, r.text
