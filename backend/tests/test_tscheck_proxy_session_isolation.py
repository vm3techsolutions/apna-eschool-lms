"""Criterion: Session isolation through the API dev proxy (bug fixed after iteration 2 --
the dev proxy had been reusing cookies between requests).

Exercised against the PUBLIC preview ingress URL (the actual proxy path real users/tests hit),
not localhost, since the bug was in the proxy layer itself:
- After a real user logs in (through the same proxy), a brand-new anonymous client (no cookies)
  calling GET /api/admin/dashboard and GET /api/student/home must still get 401 (not silently
  reuse the previous caller's session).
- An authenticated STUDENT cookie calling /api/admin/dashboard must get 403 (authenticated, but
  wrong role) -- not 401.
"""
import httpx
import pytest

PUBLIC_BASE = "https://apna-school-2--89bw5q1h.preview.emergentagent.com/api"
STUDENT_LOGIN = {"identifier": "student@dpa.edu.in", "password": "Demo@1234"}


@pytest.fixture(scope="module")
def public_api_reachable():
    try:
        r = httpx.get(f"{PUBLIC_BASE}/health", timeout=15.0)
    except httpx.HTTPError as e:
        pytest.skip(f"public preview ingress unreachable from this sandbox: {e}")
    if r.status_code >= 500:
        pytest.skip(f"public preview ingress unhealthy: {r.status_code}")


def test_anonymous_calls_return_401_after_another_user_logged_in(public_api_reachable):
    # Step 1: a real user logs in through the SAME proxy path.
    with httpx.Client(base_url=PUBLIC_BASE, timeout=30.0) as logged_in:
        r = logged_in.post("/auth/login", json=STUDENT_LOGIN)
        assert r.status_code == 200, r.text
        me = logged_in.get("/auth/me")
        assert me.status_code == 200
        assert me.json()["user"]["email"] == STUDENT_LOGIN["identifier"]

        # Step 2: a brand-new client with NO cookies hits the same proxy right after.
        # If the proxy were reusing cookies between requests, this would leak the session above.
        with httpx.Client(base_url=PUBLIC_BASE, timeout=30.0) as anon:
            r_admin = anon.get("/admin/dashboard")
            assert r_admin.status_code == 401, (
                f"expected 401 for unauthenticated /admin/dashboard, got {r_admin.status_code}: {r_admin.text}"
            )

            r_student_home = anon.get("/student/home")
            assert r_student_home.status_code == 401, (
                f"expected 401 for unauthenticated /student/home, got {r_student_home.status_code}: {r_student_home.text}"
            )

            # Anon client must genuinely have no session -- /auth/me should also reject it.
            anon_me = anon.get("/auth/me")
            assert anon_me.status_code == 401, f"anon client leaked a session: {anon_me.text}"


def test_student_cookie_gets_403_not_401_on_admin_api(public_api_reachable):
    with httpx.Client(base_url=PUBLIC_BASE, timeout=30.0) as student:
        r = student.post("/auth/login", json=STUDENT_LOGIN)
        assert r.status_code == 200, r.text

        r_admin = student.get("/admin/dashboard")
        assert r_admin.status_code == 403, (
            f"authenticated student hitting admin API should be 403 (wrong role), got {r_admin.status_code}: {r_admin.text}"
        )
