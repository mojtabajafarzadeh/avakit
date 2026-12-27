"""App-level tests: license notices router and static UI serving on top of avakit-core."""
import pytest
from fastapi.testclient import TestClient

from avakit.config import Settings
from avakit_app.main import create_app

TOKEN = "test-token-app"
H = {"X-Avakit-Token": TOKEN}


@pytest.fixture()
def app(tmp_path):
    # An empty data dir is enough: these tests do not run jobs.
    return create_app(
        Settings(port=8765, data_dir=tmp_path / "data"),
        token=TOKEN,
        token_provided=True,
        static_dir=tmp_path / "no-web",
    )


@pytest.fixture()
def client(app):
    with TestClient(app, base_url="http://localhost:8765", headers=H) as c:
        yield c


# ---------------------------------------------------------------- notices
def test_notices_lists_components_and_pypdfium2_licenses(client):
    r = client.get("/api/notices")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["has_notices_file"] is True
    assert d["has_license_file"] is True
    assert len(d["components"]) >= 10
    names = " ".join(c.get("Component", "") for c in d["components"])
    for expected in ("tinyasr", "pokka", "DPDFNet", "Bina", "pypdfium2", "PDFium", "Vazirmatn", "ffmpeg"):
        assert expected in names, expected
    bina_row = next(c for c in d["components"] if "Bina" in c.get("Component", ""))
    assert "CC BY-NC 4.0" in bina_row["License"]
    p = d["pypdfium2"]
    if p["installed"]:
        assert p["version"]
        files = [f["name"] for f in p["files"]]
        assert "LICENSES/BSD-3-Clause.txt" in files
        assert "LICENSES/Apache-2.0.txt" in files
        assert "BUILD_LICENSES/pdfium.txt" in files


def test_notices_file_read_and_traversal_rejected(client):
    r = client.get("/api/notices/file", params={"path": "LICENSES/BSD-3-Clause.txt"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["name"] == "LICENSES/BSD-3-Clause.txt"
    assert "Redistribution" in d["text"] and d["size"] > 100

    r = client.get("/api/notices/file", params={"path": "../../etc/passwd"})
    assert r.status_code == 404, r.text
    assert r.json()["code"] == "not_found"


def test_notices_requires_token(client):
    assert client.get("/api/notices", headers={"X-Avakit-Token": ""}).status_code == 403


# ---------------------------------------------------------------- static UI / SPA
def _web_dir(tmp_path):
    web = tmp_path / "web"
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_text("<!doctype html><div id=root></div>", encoding="utf-8")
    (web / "assets" / "app.js").write_text("console.log('ok');", encoding="utf-8")
    return web


def test_static_ui_serving(tmp_path):
    app = create_app(
        Settings(port=8765, data_dir=tmp_path / "data"),
        token=TOKEN,
        token_provided=True,
        static_dir=_web_dir(tmp_path),
    )
    with TestClient(app, base_url="http://localhost:8765", headers=H) as c:
        r = c.get("/")
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/html")
        assert "<div id=root>" in r.text
        # client-side route falls back to index.html
        r = c.get("/library")
        assert r.status_code == 200
        assert "<div id=root>" in r.text
        r = c.get("/assets/app.js")
        assert r.status_code == 200
        assert "console.log" in r.text
        # API paths never fall back to index.html
        r = c.get("/api/does-not-exist")
        assert r.status_code == 404
        assert r.json()["code"] == "not_found"
        # no traversal outside the web dir
        r = c.get("/..%2F..%2Fetc%2Fpasswd")
        assert "root:" not in r.text
        # API still works alongside the catch-all route
        assert c.get("/api/health").json()["status"] == "ok"


def test_static_ui_does_not_require_token(tmp_path):
    app = create_app(
        Settings(port=8765, data_dir=tmp_path / "data"),
        token=TOKEN,
        token_provided=True,
        static_dir=_web_dir(tmp_path),
    )
    with TestClient(app, base_url="http://localhost:8765") as c:
        assert c.get("/").status_code == 200
        assert c.get("/library").status_code == 200
        assert c.get("/api/engines").status_code == 403


def test_notices_is_combined_with_core_notices(client):
    # The app's own notices (Vazirmatn) and the core submodule notices are both listed.
    d = client.get("/api/notices").json()
    names = " ".join(c.get("Component", "") for c in d["components"])
    assert "Vazirmatn" in names
    assert "tinyasr" in names
