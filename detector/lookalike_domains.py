"""
Lightweight Lookalike-Domain Detector for Indian Banks and Payment Brands.

Domain fuzzing techniques (omission, repetition, transposition, hyphenation,
replacement, insertion, ASCII homoglyph substitution, and Unicode/IDN
confusables) adapted from:
  dnstwist (https://github.com/elceef/dnstwist)
  Copyright 2015-2023 Marcin Ulikowski
  Licensed under the Apache License, Version 2.0 (see THIRD_PARTY_LICENSES/dnstwist-APACHE-2.0.txt)
"""

from __future__ import annotations

import re
import urllib.parse
from typing import Any

# Official domains per protected Indian bank / payment / govt brand.
# Note: Only exact matches or subdomains of these domains are considered genuine.
INDIAN_BRAND_DOMAINS: dict[str, tuple[str, ...]] = {
    "SBI": ("sbi.co.in", "onlinesbi.sbi", "onlinesbi.com", "sbicard.com"),
    "HDFC Bank": ("hdfcbank.com", "hdfc.com"),
    "ICICI Bank": ("icicibank.com",),
    "Axis Bank": ("axisbank.com",),
    "Kotak Mahindra Bank": ("kotak.com", "kotakbank.com"),
    "PNB": ("pnbindia.in",),
    "Bank of Baroda": ("bankofbaroda.in",),
    "Canara Bank": ("canarabank.com",),
    "Yes Bank": ("yesbank.in",),
    "IndusInd Bank": ("indusind.com",),
    "Paytm": ("paytm.com", "paytmbank.com"),
    "PhonePe": ("phonepe.com",),
    "Google Pay": ("pay.google.com",),
    "Razorpay": ("razorpay.com",),
    "NPCI / BHIM": ("npci.org.in", "bhimupi.org.in"),
    "UIDAI (Aadhaar)": ("uidai.gov.in",),
    "Income Tax India": ("incometax.gov.in",),
    "India Post": ("indiapost.gov.in",),
}

# Brand keywords for combosquatting checks (e.g., sbi-kyc-update.invalid, paytm-refund.tk).
BRAND_KEYWORDS: dict[str, tuple[str, ...]] = {
    "SBI": ("onlinesbi", "sbiyono", "sbicard", "sbi"),
    "HDFC Bank": ("hdfcbank", "hdfc"),
    "ICICI Bank": ("icicibank", "icici"),
    "Axis Bank": ("axisbank",),
    "Kotak Mahindra Bank": ("kotakbank", "kotak"),
    "PNB": ("pnbindia", "pnb"),
    "Bank of Baroda": ("bankofbaroda",),
    "Paytm": ("paytmbank", "paytm"),
    "PhonePe": ("phonepe",),
    "Razorpay": ("razorpay",),
    "NPCI / BHIM": ("bhimupi", "npci"),
    "UIDAI (Aadhaar)": ("uidai", "aadhaar"),
    "Income Tax India": ("incometax",),
    "India Post": ("indiapost",),
}

# Subset of dnstwist Fuzzer.glyphs_ascii + qwerty adjacency for lightweight pure-Python matching.
_ASCII_GLYPHS: dict[str, tuple[str, ...]] = {
    "0": ("o",),
    "1": ("l", "i"),
    "3": ("8",),
    "5": ("s",),
    "b": ("d", "lb"),
    "c": ("e",),
    "d": ("b", "cl"),
    "e": ("c", "3"),
    "g": ("q",),
    "i": ("1", "l"),
    "l": ("1", "i"),
    "m": ("n", "rn"),
    "n": ("m", "r"),
    "o": ("0",),
    "q": ("g",),
    "s": ("5",),
    "u": ("v",),
    "v": ("u",),
    "w": ("vv",),
    "rn": ("m",),
    "cl": ("d",),
}

_QWERTY: dict[str, str] = {
    "a": "qwsz", "b": "vghn", "c": "xdfv", "d": "rfcxse", "e": "4rdsw3",
    "f": "tgvcdr", "g": "yhbvft", "h": "ujnbgy", "i": "9okju8", "j": "ikmnhu",
    "k": "olmji", "l": "kop", "m": "njk", "n": "bhjm", "o": "0plki9",
    "p": "lo0", "q": "12wa", "r": "5tfde4", "s": "edxzaw", "t": "6ygfr5",
    "u": "8ijhy7", "v": "cfgb", "w": "3esaq2", "x": "zsdc", "y": "7uhgt6",
    "z": "asx",
}

_UNICODE_CONFUSABLES: dict[str, str] = {
    "а": "a", "с": "c", "ԁ": "d", "е": "e", "ԍ": "g", "һ": "h", "і": "i",
    "ј": "j", "к": "k", "ӏ": "l", "м": "m", "о": "o", "р": "p", "ԛ": "q",
    "ѕ": "s", "т": "t", "ѵ": "v", "ԝ": "w", "х": "x", "у": "y",
}


def _split_sld_tld(domain: str) -> tuple[str, str]:
    """Split a registered domain into (primary_label, tld_suffix) cleanly."""
    parts = domain.split(".")
    if len(parts) >= 3 and parts[-2] in ("co", "gov", "org", "ac", "net", "edu"):
        return parts[-3], ".".join(parts[-2:])
    if len(parts) >= 2:
        return parts[-2], parts[-1]
    return domain, ""


def _generate_dnstwist_variants(label: str) -> dict[str, str]:
    """Generate {variant_label: fuzzer_name} using dnstwist's core fuzzing methods."""
    variants: dict[str, str] = {}

    def _add(v: str, kind: str) -> None:
        if v and v != label and v not in variants:
            variants[v] = kind

    # 1. Omission
    for i in range(len(label)):
        _add(label[:i] + label[i + 1 :], "omission")
    # 2. Repetition
    for i, ch in enumerate(label):
        _add(label[:i] + ch + label[i:], "repetition")
    # 3. Transposition
    for i in range(len(label) - 1):
        if label[i] != label[i + 1]:
            _add(label[:i] + label[i + 1] + label[i] + label[i + 2 :], "transposition")
    # 4. Hyphenation
    for i in range(1, len(label)):
        _add(label[:i] + "-" + label[i:], "hyphenation")
    # 5. Homoglyph (1-char and 2-char digraphs)
    for i, ch in enumerate(label):
        for g in _ASCII_GLYPHS.get(ch, ()):
            _add(label[:i] + g + label[i + 1 :], "homoglyph")
    for i in range(len(label) - 1):
        digraph = label[i : i + 2]
        for g in _ASCII_GLYPHS.get(digraph, ()):
            _add(label[:i] + g + label[i + 2 :], "homoglyph")
    # 6. Replacement (QWERTY typos)
    for i, ch in enumerate(label):
        for adj in _QWERTY.get(ch, ""):
            _add(label[:i] + adj + label[i + 1 :], "replacement")
    # 7. Insertion (adjacent key)
    for i in range(len(label) - 1):
        for adj in _QWERTY.get(label[i], ""):
            _add(label[:i] + adj + label[i:], "insertion")
            _add(label[: i + 1] + adj + label[i + 1 :], "insertion")

    return variants


# Precompute lookup tables once at import time for fast O(1) checks.
_OFFICIAL_DOMAINS: dict[str, str] = {}
_VARIANT_INDEX: dict[str, list[tuple[str, str, str]]] = {}

for _brand, _domains in INDIAN_BRAND_DOMAINS.items():
    for _official in _domains:
        _OFFICIAL_DOMAINS[_official] = _brand
        _sld, _ = _split_sld_tld(_official)
        if len(_sld) >= 4:
            for _var, _kind in _generate_dnstwist_variants(_sld).items():
                _VARIANT_INDEX.setdefault(_var, []).append((_brand, _official, _kind))
            _VARIANT_INDEX.setdefault(_sld, []).append((_brand, _official, "wrong-tld"))


def _extract_host(url_or_domain: str) -> str:
    raw = (url_or_domain or "").strip()
    if not raw:
        return ""
    if "://" not in raw:
        raw = "http://" + raw
    parsed = urllib.parse.urlparse(raw)
    host = (parsed.hostname or "").lower().rstrip(".")
    if host.startswith("xn--") or ".xn--" in host:
        try:
            host = host.encode("ascii").decode("idna").lower()
        except Exception:
            pass
    # Map common Cyrillic homoglyphs back to ASCII for comparison
    mapped = "".join(_UNICODE_CONFUSABLES.get(ch, ch) for ch in host)
    return mapped


def _is_official_host(host: str) -> str | None:
    """Return official brand name if host is an exact official domain or subdomain."""
    for official, brand in _OFFICIAL_DOMAINS.items():
        if host == official or host.endswith("." + official):
            return brand
    return None


def check_lookalike_domain(url_or_domain: str) -> dict[str, Any]:
    """Check whether a URL/domain imitates a well-known Indian bank or payment brand."""
    host = _extract_host(url_or_domain)
    if not host:
        return {"is_lookalike": False, "host": "", "matched_brand": None, "official_domain": None, "technique": None, "reason": None}

    official_brand = _is_official_host(host)
    if official_brand is not None:
        return {
            "is_lookalike": False,
            "is_official": True,
            "host": host,
            "matched_brand": official_brand,
            "official_domain": host,
            "technique": None,
            "reason": None,
        }

    # Check raw Unicode/IDN homoglyph presence before confusable folding
    raw_host = ""
    raw_input = (url_or_domain or "").strip()
    if raw_input:
        parsed_raw = urllib.parse.urlparse(raw_input if "://" in raw_input else "http://" + raw_input)
        raw_host = (parsed_raw.hostname or "").lower().rstrip(".")
    has_idn_homoglyph = raw_host != host or "xn--" in raw_host

    sld, _ = _split_sld_tld(host)

    # 1. Exact dnstwist fuzzer or wrong-TLD match on the registered domain label
    hits = _VARIANT_INDEX.get(sld)
    if hits:
        brand, official, technique = hits[0]
        if has_idn_homoglyph:
            technique = "idn-homoglyph"
        return {
            "is_lookalike": True,
            "is_official": False,
            "host": host,
            "matched_brand": brand,
            "official_domain": official,
            "technique": technique,
            "reason": f"lookalike bank domain ({brand}: {host} imitates {official} via {technique})",
        }

    # 2. Combosquatting / brand-keyword impersonation in host labels (e.g., sbi-kyc-demo.invalid, paytm-refund.tk)
    tokens = [tok for tok in re.split(r"[.-]+", host) if tok]
    joined_sld = sld.replace("-", "")
    for brand, keywords in BRAND_KEYWORDS.items():
        official = INDIAN_BRAND_DOMAINS[brand][0]
        for kw in keywords:
            if kw in tokens or (len(kw) >= 5 and kw in joined_sld):
                technique = "idn-homoglyph" if has_idn_homoglyph else "combosquatting"
                return {
                    "is_lookalike": True,
                    "is_official": False,
                    "host": host,
                    "matched_brand": brand,
                    "official_domain": official,
                    "technique": technique,
                    "reason": f"lookalike bank domain ({brand}: {host} imitates {official} via {technique})",
                }

    return {
        "is_lookalike": False,
        "is_official": False,
        "host": host,
        "matched_brand": None,
        "official_domain": None,
        "technique": None,
        "reason": None,
    }
