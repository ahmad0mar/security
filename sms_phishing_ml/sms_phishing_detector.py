"""
SMS Phishing (Smishing) Detection using TF-IDF + LinearSVC.

Ported and adapted from:
  Spam-Detection-System (https://github.com/Userunknown84/Spam-Detection-System)
  Licensed under the MIT License (Copyright (c) 2026 Userunknown84).

Mirrors PhishingHunter's `email_phishing_ml/` layout while running natively on
PhishingHunter's pinned scikit-learn==1.8.0 environment (resolving the 1.6.1
pickle incompatibility from Spam-Detection-System).
"""

from __future__ import annotations

import math
import os
import re
from typing import TYPE_CHECKING, Any, Callable

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.svm import LinearSVC

if TYPE_CHECKING:
    import pandas as pd

VALID_LABELS = ("ham", "spam", "smishing")

_HTTP_URL_RE = re.compile(r"https?://[^\s<>\"'\]\)]+", re.IGNORECASE)
_BARE_URL_RE = re.compile(
    r"(?<![@\w.-])(?:www\.)?[a-zA-Z0-9-]+\.(?:com|in|co\.in|org|net|xyz|top|tk|ml|ga|cf|gq|ly|info|click|link|sbi|bank)(?:/[^\s<>\"'\]\)]*)?",
    re.IGNORECASE,
)

_SMS_REASON_PATTERNS: list[tuple[re.Pattern[str], str, int]] = [
    (
        re.compile(
            r"\b(upi\s+collect|approve\s+(the\s+)?(pending\s+)?upi|enter\s+(your\s+)?(upi\s+)?(m?pin|pin)\s+to\s+(receive|credit|claim)|scan\s+qr.{0,25}receive)\b",
            re.I,
        ),
        "UPI collect / asks PIN to receive money",
        50,
    ),
    (
        re.compile(
            r"\b(anydesk|teamviewer|quicksupport|\.apk\b|share\s+(your\s+)?(otp|cvv|pin|mpin)|enter\s+(card|cvv|atm\s+pin|upi\s+pin|mpin))\b",
            re.I,
        ),
        "asks for OTP / PIN or remote access",
        50,
    ),
    (
        re.compile(
            r"\b(electricity|power\s+supply|bescom|msedcl|tata\s*power|bses|png\s+gas).{0,60}\b(disconnect|cut\s+tonight|tonight|unpaid\s+bill|officer)\b",
            re.I,
        ),
        "electricity bill disconnection scam",
        45,
    ),
    (
        re.compile(
            r"\b(kyc|e-?kyc|pan\s*card|aadhaar).{0,55}\b(expire[sd]?|suspend(ed)?|block(ed)?|deactivat(ed)?|frozen|re-?verify|update|hold)\b"
            r"|\b(suspend(ed)?|block(ed)?|deactivat(ed)?|frozen).{0,45}\b(kyc|pan|aadhaar|netbanking|yono|wallet|upi)\b",
            re.I,
        ),
        "urgent KYC threat",
        40,
    ),
    (
        re.compile(
            r"\b(india\s*post|speed\s*post|bluedart|dtdc|delhivery|fedex|courier|parcel|shipment).{0,65}\b(customs|re-?delivery\s+fee|handling\s+fee|detained|seized|pay\s+rs\.?\s*\d+|update\s+(pin\s*code|address))\b",
            re.I,
        ),
        "courier / customs fee scam",
        35,
    ),
    (
        re.compile(
            r"\b(trai|sim\s*(card)?\s*will\s+be\s+blocked|income\s+tax|itr\s+refund|e-?challan|fastag\s+is\s+blacklisted|epfo|uidai).{0,55}\b(blocked|refund|summons|blacklisted|verify|suspend|mandatory)\b",
            re.I,
        ),
        "impersonates govt / telecom urgent notice",
        35,
    ),
    (
        re.compile(r"\b(urgent|immediately|within\s+\d+\s+hours?|act\s+now|final\s+(notice|warning)|today\s+only|before\s+midnight)\b", re.I),
        "urgent action pressure",
        15,
    ),
    (
        re.compile(r"\b(kbc|lucky\s+draw|bumper\s+prize|zero\s*cibil|0%\s*interest|royal\s+rummy|crypto\s+trading\s+bot|work\s+from\s+home.{0,25}earn|claim\s+cashback)\b", re.I),
        "suspicious financial lure",
        30,
    ),
]


def normalize_sms_text(text: str) -> str:
    """Replace URLs with a neutral token so TF-IDF learns message intent, not raw URLs."""
    normalized = _HTTP_URL_RE.sub(" URLTOKEN ", text or "")
    normalized = _BARE_URL_RE.sub(" URLTOKEN ", normalized)
    return re.sub(r"\s+", " ", normalized).strip()


def extract_urls(text: str, max_urls: int = 5) -> list[str]:
    """Extract and normalize unique URLs from an SMS message."""
    if not text:
        return []
    found: list[str] = []
    seen: set[str] = set()

    def _add(raw: str, add_scheme: bool = False) -> None:
        cleaned = raw.rstrip(".,;:!?)'\"")
        if not cleaned:
            return
        normalized = f"http://{cleaned}" if add_scheme and not cleaned.lower().startswith(("http://", "https://")) else cleaned
        key = normalized.lower()
        if key not in seen:
            seen.add(key)
            found.append(normalized)

    for match in _HTTP_URL_RE.findall(text):
        _add(match, add_scheme=False)
        if len(found) >= max_urls:
            return found

    # Also catch bare domain links without http:// (not overlapping already captured http URLs)
    scrubbed = _HTTP_URL_RE.sub(" ", text)
    for match in _BARE_URL_RE.findall(scrubbed):
        _add(match, add_scheme=True)
        if len(found) >= max_urls:
            break

    return found


def apply_indian_rules(text: str) -> tuple[int, list[str]]:
    """Apply India-specific fintech & scam rule heuristics on top of ML predictions."""
    reasons: list[str] = []
    score = 0
    is_otp_warning = bool(re.search(r"\b(do\s+not|never|don't)\s+share\b.{0,25}\botp\b", text, re.I))
    for pattern, reason, weight in _SMS_REASON_PATTERNS:
        if reason == "asks for OTP / PIN or remote access" and is_otp_warning and not re.search(
            r"\b(share\s+your\s+otp|enter\s+(card|cvv|atm\s+pin|upi\s+pin|mpin)|anydesk|teamviewer|\.apk)\b", text, re.I
        ):
            continue
        if pattern.search(text):
            reasons.append(reason)
            score += weight
    return min(95, score), reasons


def extract_text_reasons(text: str) -> list[str]:
    """Return human-readable risk reasons detected in SMS wording."""
    _, reasons = apply_indian_rules(text)
    return reasons


class SMSPhishingDetector:
    """TF-IDF + LinearSVC SMS classifier supporting ham, spam, and smishing."""

    def __init__(self, model_dir: str | None = None, dataset_path: str | None = None) -> None:
        base_dir = model_dir or os.path.dirname(os.path.abspath(__file__))
        self.model_dir = base_dir
        self.model_path = os.path.join(base_dir, "sms_svm_model.pkl")
        self.vectorizer_path = os.path.join(base_dir, "sms_tfidf_vectorizer.pkl")
        self.label_encoder_path = os.path.join(base_dir, "sms_label_encoder.pkl")
        self.dataset_path = dataset_path or os.path.join(base_dir, "sms.csv")

        self.model: LinearSVC | None = None
        self.vectorizer: TfidfVectorizer | None = None
        self.label_encoder: LabelEncoder | None = None

        self.load_or_create_model()

    def create_sample_dataset(self) -> pd.DataFrame:
        """Starter dataset used when no external sms.csv has been trained yet."""
        import pandas as pd
        rows = [
            # smishing
            ("URGENT: Your bank account is suspended. Verify KYC immediately at http://example-kyc-check.invalid/login", "smishing"),
            ("Dear customer your account will be blocked today. Share OTP and update PAN at http://verify-bank-demo.invalid", "smishing"),
            ("Alert: Suspicious login detected on your wallet. Confirm PIN now at http://secure-wallet-demo.invalid", "smishing"),
            ("Your ATM debit card is temporarily deactivated. Click http://card-reactivate-demo.invalid to verify", "smishing"),
            ("Final notice: Update KYC details within 24 hours or your netbanking access will be frozen", "smishing"),
            ("You received a payment collect request. Enter UPI PIN to claim cashback at http://claim-bonus-demo.invalid", "smishing"),
            # spam
            ("CONGRATULATIONS! You won a FREE iPhone 16! Claim your prize now reply WIN", "spam"),
            ("Limited time offer! Get 90% discount on luxury watches today only. Call now!", "spam"),
            ("You have been selected for an instant zero-interest loan of 500000! Apply now", "spam"),
            ("FREE cash bonus waiting! Click here to claim your reward before midnight", "spam"),
            ("Win big! Guaranteed stock market tips with 10x returns, join our VIP group today", "spam"),
            ("Exclusive deal: Buy 1 get 3 free on festive vouchers, offer valid today only!", "spam"),
            # ham
            ("Hey, are we still meeting at 5 pm near the coffee shop?", "ham"),
            ("Your OTP for login is 482910. Do not share this OTP with anyone.", "ham"),
            ("Rs. 450.00 debited from A/C XX1234 on 27-11 for grocery store purchase.", "ham"),
            ("Hi mom, I reached the office safely. Will call you after dinner.", "ham"),
            ("Reminder: Team standup moved to 10:30 AM tomorrow in Conference Room B.", "ham"),
            ("Your package #44192 is out for delivery today between 2 PM and 5 PM.", "ham"),
        ]
        return pd.DataFrame(rows, columns=["text", "label"])

    def train_from_dataframe(self, df: pd.DataFrame, max_features: int = 5000) -> dict[str, Any]:
        """Train TF-IDF + LinearSVC + LabelEncoder from a DataFrame and save artifacts."""
        clean = df.copy()
        if "text" not in clean.columns and "message" in clean.columns:
            clean = clean.rename(columns={"message": "text"})
        if "text" not in clean.columns or "label" not in clean.columns:
            raise ValueError("Dataset must contain 'text' (or 'message') and 'label' columns.")

        clean = clean[["text", "label"]].dropna()
        clean["text"] = clean["text"].astype(str).str.strip()
        clean["label"] = clean["label"].astype(str).str.strip().str.lower()
        clean = clean[(clean["text"] != "") & (clean["label"].isin(VALID_LABELS))]
        if len(clean) < 9:
            raise ValueError("Need at least 9 valid SMS rows to train.")

        normalized_texts = clean["text"].map(normalize_sms_text)
        label_encoder = LabelEncoder()
        y = label_encoder.fit_transform(clean["label"])

        held_out_accuracy: float | None = None
        if len(clean) >= 15 and clean["label"].value_counts().min() >= 2:
            X_train, X_test, y_train, y_test = train_test_split(
                normalized_texts, y, test_size=0.2, random_state=42, stratify=y
            )
            eval_vec = TfidfVectorizer(max_features=max_features, ngram_range=(1, 2), sublinear_tf=True)
            eval_model = LinearSVC(class_weight="balanced", random_state=42)
            eval_model.fit(eval_vec.fit_transform(X_train), y_train)
            held_out_accuracy = float(accuracy_score(y_test, eval_model.predict(eval_vec.transform(X_test))))

        vectorizer = TfidfVectorizer(max_features=max_features, ngram_range=(1, 2), sublinear_tf=True)
        X_full = vectorizer.fit_transform(normalized_texts)
        model = LinearSVC(class_weight="balanced", random_state=42)
        model.fit(X_full, y)

        self.model = model
        self.vectorizer = vectorizer
        self.label_encoder = label_encoder
        self.save_model()

        return {
            "samples": int(len(clean)),
            "classes": list(label_encoder.classes_),
            "held_out_accuracy": held_out_accuracy,
        }

    def train_from_csv(self, csv_path: str | None = None, max_features: int = 5000) -> dict[str, Any]:
        """Train and persist the SMS classifier from a CSV file."""
        import pandas as pd
        target = csv_path or self.dataset_path
        if not os.path.isfile(target):
            raise FileNotFoundError(f"SMS dataset not found: {target}")
        df = pd.read_csv(target)
        return self.train_from_dataframe(df, max_features=max_features)

    def train_model(self) -> dict[str, Any]:
        """Train using sms.csv if present, otherwise fall back to the starter dataset."""
        if os.path.isfile(self.dataset_path):
            return self.train_from_csv(self.dataset_path)
        return self.train_from_dataframe(self.create_sample_dataset())

    def save_model(self) -> None:
        """Persist trained SMS model artifacts with joblib."""
        os.makedirs(self.model_dir, exist_ok=True)
        joblib.dump(self.model, self.model_path)
        joblib.dump(self.vectorizer, self.vectorizer_path)
        joblib.dump(self.label_encoder, self.label_encoder_path)

    def load_model(self) -> bool:
        """Load persisted SMS model artifacts if all three exist."""
        paths = (self.model_path, self.vectorizer_path, self.label_encoder_path)
        if not all(os.path.isfile(p) for p in paths):
            return False
        try:
            self.model = joblib.load(self.model_path)
            self.vectorizer = joblib.load(self.vectorizer_path)
            self.label_encoder = joblib.load(self.label_encoder_path)
            return True
        except Exception:
            self.model = None
            self.vectorizer = None
            self.label_encoder = None
            return False

    def load_or_create_model(self) -> None:
        """Load existing model artifacts or train a fresh baseline model."""
        if not self.load_model():
            self.train_model()

    @staticmethod
    def _softmax(scores: np.ndarray) -> np.ndarray:
        shifted = scores - np.max(scores)
        exps = np.exp(shifted)
        return exps / np.sum(exps)

    def predict_sms(self, text: str) -> dict[str, Any]:
        """Classify an SMS message and return label, confidence, and 0-100 risk score."""
        if not self.model or not self.vectorizer or not self.label_encoder:
            raise RuntimeError("SMS phishing model is not initialized.")

        cleaned = normalize_sms_text(text)
        if not cleaned:
            raise ValueError("SMS text cannot be empty.")

        vec = self.vectorizer.transform([cleaned])
        pred_idx = int(self.model.predict(vec)[0])
        label = str(self.label_encoder.inverse_transform([pred_idx])[0])

        raw_scores = self.model.decision_function(vec)
        if raw_scores.ndim == 1:
            # Binary fallback if dataset has only 2 classes
            margin = float(raw_scores[0])
            p1 = 1.0 / (1.0 + math.exp(-margin))
            probs = {
                str(self.label_encoder.classes_[0]): round(1.0 - p1, 4),
                str(self.label_encoder.classes_[1]): round(p1, 4),
            }
        else:
            softmax_probs = self._softmax(raw_scores[0])
            probs = {
                str(cls): round(float(prob), 4)
                for cls, prob in zip(self.label_encoder.classes_, softmax_probs)
            }

        confidence = float(probs.get(label, 0.5))
        scam_prob = float(probs.get("smishing", 0.0) + probs.get("spam", 0.0))
        # Ensure predicted ham stays low risk and predicted spam/smishing scores meaningfully high
        if label == "ham":
            risk_score = int(round(min(35.0, scam_prob * 100.0)))
        else:
            risk_score = int(round(max(55.0, min(98.0, scam_prob * 100.0))))

        return {
            "label": label,
            "is_scam": label in ("spam", "smishing"),
            "risk_score": risk_score,
            "confidence": round(confidence, 4),
            "probabilities": probs,
            "source": "sms_ml",
        }

    def analyze_with_links(
        self,
        text: str,
        url_checker: Callable[[str], dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Run SMS ML classification + Indian rule layer + URL fusion into one combined verdict."""
        ml_result = self.predict_sms(text)
        extracted_urls = extract_urls(text)
        url_checks: list[dict[str, Any]] = []

        if url_checker is not None:
            for url in extracted_urls:
                url_checks.append(url_checker(url))

        rule_score, rule_reasons = apply_indian_rules(text)
        reasons = list(rule_reasons)
        ml_score = int(ml_result["risk_score"])
        suspicious_urls = [u for u in url_checks if u.get("is_suspicious") or u.get("risk_score", 0) >= 50]
        max_url_score = max((int(round(u.get("risk_score", 0))) for u in url_checks), default=0)

        base_text_risk = max(ml_score, rule_score)
        if rule_score >= 35 and ml_result["is_scam"]:
            base_text_risk = min(100, base_text_risk + 5)

        if suspicious_urls:
            blended = int(round(0.45 * base_text_risk + 0.55 * max_url_score))
            combined_risk = max(base_text_risk, max_url_score, blended)
            if ml_result["is_scam"] or rule_score >= 35:
                combined_risk = min(100, combined_risk + 5)
            reasons.append("suspicious link")
            for u in suspicious_urls:
                for flag in u.get("reasons", []):
                    if flag not in reasons:
                        reasons.append(flag)
        elif url_checks:
            combined_risk = max(base_text_risk, min(40, max_url_score))
        else:
            combined_risk = base_text_risk

        if ml_result["is_scam"]:
            pct = int(round(ml_result["confidence"] * 100))
            reasons.append(f"ML classifier flagged {ml_result['label']} ({pct}% confidence)")

        # Deduplicate preserving order
        deduped_reasons = list(dict.fromkeys(reasons))

        if suspicious_urls and combined_risk >= 50:
            final_label = "smishing"
        elif rule_score >= 40:
            final_label = "smishing"
        elif ml_result["is_scam"]:
            final_label = ml_result["label"]
        elif combined_risk >= 50:
            final_label = "smishing"
        else:
            final_label = "ham"

        if combined_risk >= 80:
            verdict = "CRITICAL"
        elif combined_risk >= 60:
            verdict = "HIGH"
        elif combined_risk >= 40:
            verdict = "SUSPICIOUS"
        else:
            verdict = "SAFE"

        is_scam = final_label in ("spam", "smishing") or combined_risk >= 50

        return {
            "label": final_label,
            "is_scam": is_scam,
            "risk_score": int(max(0, min(100, combined_risk))),
            "verdict": verdict,
            "confidence": ml_result["confidence"],
            "probabilities": ml_result["probabilities"],
            "reasons": deduped_reasons,
            "rule_score": rule_score,
            "rule_reasons": rule_reasons,
            "extracted_urls": extracted_urls,
            "url_checks": url_checks,
            "ml_result": ml_result,
            "source": "sms_url_rules_fusion",
        }
