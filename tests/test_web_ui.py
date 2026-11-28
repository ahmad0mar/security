"""Tests for the standalone Claude-inspired Web Dashboard and /lookalike_check API."""
import os
import socket
import sys

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, ROOT)
socket.setdefaulttimeout(3)


@pytest.fixture(scope="module")
def client():
    import api_server
    return api_server.app.test_client()


def test_dashboard_routes_serve_assets(client):
    for route in ("/", "/ui", "/api/index"):
        res = client.get(route)
        assert res.status_code == 200
        html = res.get_data(as_text=True)
        assert "Kitsune Guard" in html
        assert "Why the AI Scored It This Way" in html
        assert "Extension: OFF" in html
        assert "/ui/styles.css" in html
        assert "/ui/kitsune_preview.js" in html
        assert "/ui/app.js" in html

    css_res = client.get("/ui/styles.css")
    assert css_res.status_code == 200
    assert "#FAF9F5" in css_res.get_data(as_text=True)

    prev_res = client.get("/ui/kitsune_preview.js")
    assert prev_res.status_code == 200
    assert "toggleKitsuneWebPreview" in prev_res.get_data(as_text=True)

    js_res = client.get("/ui/app.js")
    assert js_res.status_code == 200
    assert "handleAssistantCommand" in js_res.get_data(as_text=True)


def test_vercel_entrypoint_imports():
    from api.index import app
    assert app is not None


def test_dashboard_loads_when_api_key_enabled_but_api_is_protected(monkeypatch):
    import api_server

    monkeypatch.setattr(api_server, "API_KEY", "ui-secret-key")
    c = api_server.app.test_client()

    # Dashboard static routes remain accessible so the UI can prompt for API key
    assert c.get("/").status_code == 200
    assert c.get("/ui/app.js").status_code == 200

    # /lookalike_check remains protected by X-API-Key
    assert c.get("/lookalike_check?domain=sbl.co.in").status_code == 401
    authed = c.get("/lookalike_check?domain=sbl.co.in", headers={"X-API-Key": "ui-secret-key"})
    assert authed.status_code == 200


def test_lookalike_check_domain_and_brand_radar(client):
    assert client.get("/lookalike_check").status_code == 400

    spoof = client.get("/lookalike_check?domain=paytm-refund.tk")
    assert spoof.status_code == 200
    spoof_body = spoof.get_json()
    assert spoof_body["is_lookalike"] is True
    assert spoof_body["matched_brand"] == "Paytm"

    radar = client.post("/lookalike_check", json={"domain": "sbi"})
    assert radar.status_code == 200
    radar_body = radar.get_json()
    assert radar_body["mode"] == "brand_radar"
    assert radar_body["matched_brand"] == "SBI"
    assert radar_body["variant_count"] > 0
    assert len(radar_body["sample_lookalikes"]) > 0
