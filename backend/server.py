"""POD-ONLY DEV ADAPTER — not part of the Apna E-School product.

The real backend is the Node.js/Express + Prisma + PostgreSQL API in /app/api.
This preview pod's supervisor can only start a Python process on :8001, so this
file (1) makes sure PostgreSQL and the Express API are running, and (2) forwards
every /api/* request to Express on :8002 unchanged. On Hostinger/AWS you run
`node api/src/server.js` directly and delete this folder.
"""
import asyncio
import os
import socket
import subprocess
from contextlib import asynccontextmanager

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.responses import Response

# Platform secrets (e.g. AWS S3 keys) may be written to backend/.env; Express inherits this environment.
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

API_DIR = "/app/api"
EXPRESS = "http://127.0.0.1:8002"


def _port_open(port: int) -> bool:
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def ensure_services() -> None:
    if not _port_open(5432):
        subprocess.run(["/bin/bash", f"{API_DIR}/scripts/dev-db.sh"], check=False, env={**os.environ, "PATH": "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"})
    if not _port_open(8002):
        log = open("/var/log/supervisor/express.log", "a")
        subprocess.Popen(
            ["/usr/bin/node", "--watch", "src/server.js"], cwd=API_DIR, stdout=log, stderr=log,
            start_new_session=True, env={**os.environ},
        )


def _watchdog() -> None:
    # Pod restarts can race package setup at boot; keep re-checking so Postgres/Express always come back.
    import time
    while True:
        try:
            ensure_services()
        except Exception as exc:  # noqa: BLE001 - keep the watchdog alive
            print(f"ensure_services failed: {exc}", flush=True)
        time.sleep(15)


@asynccontextmanager
async def lifespan(app: FastAPI):
    import threading
    threading.Thread(target=_watchdog, daemon=True).start()
    # Never store cookies in the shared proxy client: each request must carry only its own browser cookies.
    from http.cookiejar import CookieJar

    class _NoCookieJar(CookieJar):
        def extract_cookies(self, response, request):  # never remember Set-Cookie from Express
            return None

        def add_cookie_header(self, request):  # never attach remembered cookies
            return None

    app.state.client = httpx.AsyncClient(base_url=EXPRESS, timeout=60, cookies=httpx.Cookies(_NoCookieJar()))
    yield
    await app.state.client.aclose()


app = FastAPI(lifespan=lifespan)
HOP = {"host", "content-length", "connection", "transfer-encoding", "keep-alive"}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def proxy(path: str, request: Request):
    headers = {k: v for k, v in request.headers.items() if k.lower() not in HOP}
    headers["x-forwarded-host"] = request.headers.get("x-forwarded-host", request.headers.get("host", ""))
    body = await request.body()
    for attempt in range(20):
        try:
            req = app.state.client.build_request(request.method, f"/api/{path}", params=request.query_params, content=body, headers=headers)
            # Forward exactly the browser's own cookies, never anything the shared client remembered.
            req.headers.pop("cookie", None)
            if request.headers.get("cookie"):
                req.headers["cookie"] = request.headers["cookie"]
            r = await app.state.client.send(req)
            app.state.client.cookies.clear()
            break
        except httpx.ConnectError:
            if attempt == 0:
                ensure_services()
            await asyncio.sleep(0.5)
    else:
        return Response('{"detail":"API starting, retry shortly"}', status_code=503, media_type="application/json")
    out = Response(content=r.content, status_code=r.status_code)
    for k, v in r.headers.multi_items():
        if k.lower() not in HOP and k.lower() != "content-encoding":
            out.headers.append(k, v)
    return out
