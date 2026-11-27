"""
End-to-end demo script for the AI-Powered Phishing & Indian Fintech Fraud Detector.

Runs against the in-process Flask app by default (no extra terminal needed), or
against a live server when passed `--url http://127.0.0.1:5000`.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def run_inprocess_demo() -> int:
    import api_server

    client = api_server.app.test_client()
    headers = {}
    if api_server.API_KEY:
        headers["X-API-Key"] = api_server.API_KEY

    def get(path: str):
        r = client.get(path, headers=headers)
        return r.status_code, r.get_json()

    def post(path: str, payload: dict):
        r = client.post(path, json=payload, headers=headers)
        return r.status_code, r.get_json()

    return _execute_checks(get, post)


def run_http_demo(base_url: str, api_key: str) -> int:
    import requests

    session = requests.Session()
    session.trust_env = False
    headers = {"X-API-Key": api_key} if api_key else {}
    base = base_url.rstrip("/")

    def get(path: str):
        r = session.get(f"{base}{path}", headers=headers, timeout=10)
        return r.status_code, r.json()

    def post(path: str, payload: dict):
        r = session.post(f"{base}{path}", json=payload, headers=headers, timeout=10)
        return r.status_code, r.json()

    return _execute_checks(get, post)


def _execute_checks(get, post) -> int:
    print("=" * 60)
    print("PhishingHunter — India Fintech Fraud & Smishing Demo")
    print("=" * 60)

    # 1. Health check
    status, health = get("/health")
    print(f"\n[1] GET /health -> HTTP {status}, status={health.get('status')}, detector_loaded={health.get('detector_loaded')}")
    assert status == 200 and health.get("detector_loaded") is True

    # 2. Genuine Indian bank SMS (should PASS)
    genuine_sms = (
        "Rs. 1,250.00 debited from A/c XX4821 on 27-11-26 via UPI Ref 6321894012. "
        "Avl Bal Rs. 24,530.50. -HDFC Bank"
    )
    status, res_ok = post("/analyze_sms", {"text": genuine_sms})
    print(f"\n[2] Genuine Bank SMS -> HTTP {status}, verdict={res_ok['verdict']}, risk={res_ok['risk_score']}/100, is_scam={res_ok['is_scam']}")
    assert status == 200 and res_ok["is_scam"] is False and res_ok["risk_score"] < 40

    # 3. Fake KYC SMS with lookalike bank link (should be FLAGGED)
    fake_kyc_sms = (
        "URGENT: Your SBI YONO account is suspended. Update your KYC immediately at "
        "http://sbi-kyc-demo.invalid/verify"
    )
    status, res_kyc = post("/analyze_sms", {"text": fake_kyc_sms})
    print(f"\n[3] Fake KYC + Lookalike SMS -> HTTP {status}, verdict={res_kyc['verdict']}, risk={res_kyc['risk_score']}/100, is_scam={res_kyc['is_scam']}")
    print(f"    Reasons: {res_kyc['reasons']}")
    assert status == 200 and res_kyc["is_scam"] is True and res_kyc["risk_score"] >= 80
    assert any("lookalike bank domain" in r for r in res_kyc["reasons"])

    # 4. Harmless local test page via /analyze_source (should PASS)
    page_path = ROOT / "demo" / "harmless_test_page.html"
    html = page_path.read_text(encoding="utf-8")
    status, res_page = post("/analyze_source", {"url": "https://example.com/safety-guide.html", "source": html})
    print(f"\n[4] Harmless Test Page (/analyze_source) -> HTTP {status}, response={res_page}")
    assert status == 200
    assert not res_page.get("is_phishing", False)

    print("\nALL DEMO CHECKS PASSED!")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Run PhishingHunter integrated hackathon demo")
    parser.add_argument("--url", help="Base URL of running api_server.py (e.g. http://127.0.0.1:5000)")
    parser.add_argument("--api-key", default=os.environ.get("PH_API_KEY", ""), help="X-API-Key header if enabled")
    args = parser.parse_args()

    if args.url:
        return run_http_demo(args.url, args.api_key)
    return run_inprocess_demo()


if __name__ == "__main__":
    raise SystemExit(main())
