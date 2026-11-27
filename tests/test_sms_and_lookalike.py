"""Tests for SMS detection, URL fusion, Indian rules, lookalike domains, and demo page."""
import os
import socket
import sys
from pathlib import Path

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, ROOT)
socket.setdefaulttimeout(3)


@pytest.fixture(scope="module")
def client():
    import api_server
    return api_server.app.test_client()


def test_analyze_sms_requires_api_key(monkeypatch):
    import api_server

    monkeypatch.setattr(api_server, "API_KEY", "sms-test-key")
    c = api_server.app.test_client()

    assert c.post("/analyze_sms", json={"text": "hello"}).status_code == 401
    assert c.post("/analyze_sms", json={"text": "hello"}, headers={"X-API-Key": "wrong"}).status_code == 401
    r = c.post(
        "/analyze_sms",
        json={"text": "Rs. 450 debited from A/c XX1234. -HDFC Bank"},
        headers={"X-API-Key": "sms-test-key"},
    )
    assert r.status_code == 200


def test_analyze_sms_validates_input(client):
    assert client.post("/analyze_sms", json={}).status_code == 400
    assert client.post("/analyze_sms", json={"text": "   "}).status_code == 400


def test_genuine_bank_sms_passes(client):
    samples = [
        "Rs. 1,250.00 debited from A/c XX4821 on 27-11-26 via UPI Ref 6321894012. Avl Bal Rs. 24,530.50. -HDFC Bank",
        "849201 is your OTP for HDFC Bank NetBanking login. Do NOT share OTP with anyone.",
        "HDFC Bank: Your monthly e-statement is ready at https://www.hdfcbank.com/",
    ]
    for text in samples:
        r = client.post("/analyze_sms", json={"text": text})
        assert r.status_code == 200
        body = r.get_json()
        assert body["is_scam"] is False
        assert body["verdict"] == "SAFE"
        assert body["risk_score"] < 40


def test_fake_kyc_sms_with_lookalike_link_flagged(client):
    sms = (
        "URGENT: Your SBI YONO account is suspended. Update your KYC immediately at "
        "http://sbi-kyc-demo.invalid/verify"
    )
    r = client.post("/analyze_sms", json={"text": sms})
    assert r.status_code == 200
    body = r.get_json()
    assert body["is_scam"] is True
    assert body["verdict"] in ("HIGH", "CRITICAL")
    assert body["risk_score"] >= 80
    assert "http://sbi-kyc-demo.invalid/verify" in body["extracted_urls"]
    assert "lookalike bank domain" in body["reasons"]
    assert "suspicious link" in body["reasons"]


def test_upi_collect_and_electricity_scams_flagged(client):
    upi = "Congratulations! Rs 4999 cashback on PhonePe. Approve UPI collect request and enter UPI PIN to receive money."
    elec = "URGENT: Your electricity power will be disconnected tonight at 9:30 PM because previous bill was not updated."
    for sms in (upi, elec):
        r = client.post("/analyze_sms", json={"text": sms})
        assert r.status_code == 200
        body = r.get_json()
        assert body["is_scam"] is True
        assert body["risk_score"] >= 70
        assert len(body["reasons"]) >= 1


def test_lookalike_domain_detector_indian_brands():
    from detector.lookalike_domains import check_lookalike_domain

    assert check_lookalike_domain("https://www.hdfcbank.com/")["is_lookalike"] is False
    assert check_lookalike_domain("https://www.onlinesbi.sbi/")["is_lookalike"] is False
    assert check_lookalike_domain("https://www.wikipedia.org/")["is_lookalike"] is False

    for bad_url, expected_brand in [
        ("http://paytrn.com/login", "Paytm"),
        ("http://hdfcbnk.com/kyc", "HDFC Bank"),
        ("http://phone-pe.com/claim", "PhonePe"),
        ("http://sbi-kyc-demo.invalid/verify", "SBI"),
    ]:
        res = check_lookalike_domain(bad_url)
        assert res["is_lookalike"] is True
        assert res["matched_brand"] == expected_brand


def test_harmless_test_page_via_analyze_source(client):
    html = (Path(ROOT) / "demo" / "harmless_test_page.html").read_text(encoding="utf-8")
    r = client.post("/analyze_source", json={
        "url": "https://example.com/safety-guide.html",
        "source": html,
    })
    assert r.status_code == 200
    body = r.get_json()
    assert body.get("is_phishing", False) is False
    assert body.get("risk_score", 0) < 40
