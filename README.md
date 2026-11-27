# Phishing Hunter — AI-Powered Phishing Detection

![tests](https://github.com/<your-username>/PhishingHunter/actions/workflows/tests.yml/badge.svg)
![python](https://img.shields.io/badge/python-3.10%2B-blue)
![chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4)

A Chrome extension and Flask API that detect phishing websites and emails in real time. The
system combines a **multi-layer detection engine** with **explainable machine learning**:
URL classification, page-content analysis, behavioural monitoring and a DistilBERT email
classifier.

---

## What's new in v4: a threat-intel-trained, explainable URL model

The URL model is evaluated where it matters: on **currently active 2026 phishing**, from
**websites it has never seen** (split by registered domain). See
[docs/EVALUATION.md](docs/EVALUATION.md) for the full report.

| Model | Accuracy | Precision | Recall | ROC-AUC | False alarms on legit sites |
|---|---|---|---|---|---|
| v1 (original random forest) | 54.8% | 87.7% | 50.0% | 0.708 | 27.0% |
| v2 (better features) | 86.5% | 94.5% | 88.1% | 0.921 | 19.6% |
| **v4 (deployed)** | **93.3%** | **99.2%** | **92.4%** | **0.991** | **3.1%** |

*42,886 test URLs from 18,781 unseen websites. Phishing comes from the live
Phishing.Database feed (October 2026).*

### What changed and why

1. **The scheme bug is fixed.** v1 trained on URLs without `https://` but scored full URLs
   from the browser, so it flagged google.com as phishing. Every URL is now normalised the
   same way for training and for prediction.
2. **Richer features (450k).** Character 1-5 grams, word 1-2 grams and 25 lexical features:
   IP host, risky TLD, host entropy, brand in subdomain, punycode, shorteners, and a learned
   reputable-domain signal.
3. **Threat-intelligence training.** 151k currently active phishing URLs, plus modern
   legitimate URLs, are added to the 507k-URL Kaggle set.
   `python training/update_threat_intel.py` refreshes the feed.
4. **Honest evaluation.** URLs are de-duplicated before splitting, and fresh data is split by
   website, so no site appears in both training and test.
5. **Calibrated for real users.** Classes are re-balanced, and the decision threshold is
   tuned on a separate validation set of unseen websites to keep false alarms at or below 2%.
   On the test set it gives 3.1% false alarms at 99.2% precision.
6. **Explainable by construction.** For a linear model the log-odds are exactly
   Σ weightᵢ·valueᵢ + bias, so the popup's "Why?" box shows exact per-feature
   contributions rather than approximations.

<p align="center"><img src="docs/ai_explanation.png" width="360" alt="AI explanation in the popup"></p>

```bash
curl "http://localhost:5000/explain_url?url=http://appleid.apple.com.verify-session.xyz/signin"
```

```json
{
  "prediction": "phishing", "phishing_probability": 1.0,
  "toward_phishing":  [{"feature": "lex:suspicious_words", "contribution": 3.27},
                       {"feature": "lex:host_entropy", "contribution": 2.59},
                       {"feature": "lex:brand_in_subdomain", "contribution": 1.78}],
  "toward_legitimate": [{"feature": "lex:n_dots_host", "contribution": -0.85}]
}
```

---

## Features

### 🛡️ Website protection
- **6-layer detection engine**: basic validation and allowlist → feature analysis
  (WHOIS, SSL, domain) → content analysis → ML classification → ensemble decision → final
  verdict
- **Real-time notifications** while browsing, plus a manual scan from the popup
- **Content and behaviour analysis**: HTML source patterns, suspicious forms, redirects

### 📧 Email phishing detection
- **DistilBERT classifier** with 4 classes: Safe, Suspicious, Phishing, Malware
  (optional; see below)
- **Pattern engine** (always on): urgency, financial pressure, credential requests,
  suspicious links, sender-domain checks
- **Automatic compose detection** in Gmail, Outlook and Yahoo Mail

### 📊 User experience
- Modern popup UI with scan, email, history and settings tabs
- Detailed reports with recommendations
- A user-feedback loop for future retraining

---

## Architecture

```
┌──────────────┐   ┌────────────────┐   ┌────────────────────┐
│ Website /    │──►│ Content script │──►│ Background worker  │── notifications
│ Email page   │   │ (DOM, compose) │   │ (monitoring)       │
└──────────────┘   └────────────────┘   └─────────┬──────────┘
                                                  │ REST
┌──────────────┐                        ┌─────────▼──────────┐
│ Popup UI     │◄──────────────────────►│ Flask API          │
│ + AI "Why?"  │   /check_url           │ api_server.py      │
└──────────────┘   /explain_url         └─────────┬──────────┘
                                                  │
              ┌───────────────────────────────────┼───────────────────────────┐
              ▼                                   ▼                           ▼
   LayeredPhishingDetector            URL model v4 (url_features.py)   DistilBERT email model
   (detector/ package)                LogReg on 450k features          (optional, models/email)
```

---

## Installation

### 1. Backend

```bash
git clone https://github.com/<your-username>/PhishingHunter.git
cd PhishingHunter
python -m venv venv
# Windows: venv\Scripts\activate      macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python api_server.py
```

The API starts on `http://localhost:5000`. The URL model is included in the repo, so no
training is needed.

Or with Docker: `cp .env.example .env` (set `PH_API_KEY`), then `docker compose up -d --build`.

### Production security

| Setting | Purpose |
|---|---|
| `PH_API_KEY` | Required on every endpoint except `/health`. Paste the same key into the extension under **Settings → API server key** |
| `PH_ADMIN_KEY` | Separate key for the admin endpoints `/retrain_model` and `/learning_stats` |
| `PH_DEBUG=0` | The debug console stays off (default), because it allows remote code execution |

The server runs on **waitress**, a production WSGI server, and is rate-limited to 100
requests/min per client. Keys are compared in constant time.

### 2. Chrome extension

1. Open `chrome://extensions/` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `chrome_extension/` folder.
3. Pin **Enhanced Phishing Hunter** to the toolbar.

### 3. (Optional) DistilBERT email model

The fine-tuned email model (`model.safetensors`, 268 MB) is **not stored in this repository**,
because GitHub rejects files larger than 100 MB. Without it, email analysis automatically falls
back to the pattern engine. To enable it:

1. Get `model.safetensors` from the project's
   [Releases](https://github.com/<your-username>/PhishingHunter/releases) page, or from the
   original project archive.
2. Put it in `models/email/`. The tokenizer and config files are already there.
3. Install the extra dependencies: `pip install -r requirements-email.txt`

---

## Retraining the URL model

```bash
python training/update_threat_intel.py   # optional: pull the latest active-phishing feed
python training/train_url_model.py       # about 15 min on a laptop
```

This re-creates `models/phishing_classifier.pkl`, `models/tfidf_vectorizer.pkl` and
`models/evaluation_results.json`, which holds the Kaggle-holdout and unseen-website metrics,
the calibrated threshold, sanity checks and top indicators. The data comes from
`training/phishing_site_urls.csv` (549k Kaggle URLs) and `training/intel/` (see its README for
sources and licences). The original v1 script is kept as `training/train.py` for reference.

---

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/check_url?url=<url>` | Quick multi-layer URL check |
| POST | `/analyze_detailed` | Comprehensive website analysis |
| POST | `/analyze_source` | HTML source analysis |
| GET/POST | `/explain_url` | Explain the ML verdict for a URL (exact feature contributions) |
| GET | `/model_info` | URL-model metrics, threshold and top indicators |
| POST | `/analyze_email` | Full email analysis (AI + patterns) |
| POST | `/check_email_quick` | Fast pattern-based email check |
| POST | `/analyze_sms` | SMS / smishing analysis (ML + India fraud rules + embedded URL & lookalike checks) |
| GET/POST | `/lookalike_check` | Fast Indian bank/payment lookalike-domain & brand radar check |
| GET | `/`, `/ui` | Standalone Claude-style Web Threat Workbench & Kitsune Guard UI |
| GET | `/health` | Server health |
| POST | `/feedback` | Submit user feedback |
| GET | `/learning_stats` | Feedback statistics |

---

## Testing

```bash
pip install pytest
pytest -v
```

The 25 tests cover API-key and admin-key enforcement, and URL normalisation, lexical features, legitimate and phishing URLs, the
scheme-invariance bug fix, threshold calibration, exact explanations, recorded fresh-data
metrics, and the API endpoints including the email fallback. They run on every push via
GitHub Actions.

---

## Project structure

```
PhishingHunter/
├── api_server.py              # Flask REST API
├── phishing_detector.py       # compatibility entry point (re-exports detector/)
├── detector/                  # 6-layer detection engine, one module per layer
│   ├── layer1_validation.py   #   allowlist + URL validation
│   ├── layer2_features.py     #   domain / WHOIS / SSL features
│   ├── layer3_content.py      #   page content + behaviour
│   ├── layer4_ml.py, ml_model.py  # ML classification + model loading
│   ├── decision.py            #   layers 5-6: ensemble + final verdict
│   ├── pipeline.py            #   LayeredPhishingDetector
│   └── url_heuristics.py      #   hand-crafted features + rule fallback
├── content_analyzer.py        # HTML/content analysis
├── url_features.py            # URL featurizer + exact explanations
├── email_phishing_ml/         # email detector helpers
├── chrome_extension/          # Manifest V3 extension (popup, background, content script,
│                              #   api_auth.js adds the API key to server requests)
├── models/                    # URL model (v4) + email tokenizer/config
├── training/
│   ├── train_url_model.py     # v4 training + fresh-data evaluation
│   ├── update_threat_intel.py # refresh the active-phishing feed
│   ├── train.py               # v1 pipeline (reference)
│   ├── intel/                 # threat intel: 150k active phishing + legit URLs
│   └── phishing_site_urls.csv # Kaggle dataset (549k URLs)
├── tests/                     # pytest suite
└── docs/
```

---

## Troubleshooting

- **The extension can't connect:** start `python api_server.py` and check that
  `http://localhost:5000/health` responds.
- **"ML model not found":** run `python training/train_url_model.py`.
- **Email AI not used:** the DistilBERT weights are missing. See step 3 of Installation;
  the pattern engine still works without them.

## License

MIT. See [LICENSE](LICENSE).

---

## India Fintech Fraud & SMS Detection Additions

This hackathon build extends PhishingHunter into a unified URL + Email + Page + SMS + Lookalike-Domain fraud detection platform tailored for India-specific scams (UPI, KYC, bank alerts, electricity disconnection, courier fees):

### What Was Added
1. **SMS / Smishing Classifier (`sms_phishing_ml/`):**
   - Ported the `TfidfVectorizer` + `LinearSVC` (`ham` / `spam` / `smishing`) pipeline into [`sms_phishing_ml/sms_phishing_detector.py`](sms_phishing_ml/sms_phishing_detector.py), upgraded cleanly to `scikit-learn==1.8.0`.
   - Added [`sms_phishing_ml/sms.csv`](sms_phishing_ml/sms.csv) (150 Indian-specific labelled examples using safe `.invalid` placeholder links) and an India-specific fraud rule layer (`apply_indian_rules`) covering fake KYC/PAN/Aadhaar threats, UPI collect PIN scams, electricity bill disconnection threats, courier/customs fees, and OTP/remote-access requests.
2. **SMS + URL Fusion (`POST /analyze_sms` in `api_server.py`):**
   - Extracts URLs from SMS messages, scores them with PhishingHunter's existing URL detector + ML explainer, and returns a single combined `risk_score`, `verdict`, `extracted_urls`, and human-readable `reasons` list.
   - Enforces the same `PH_API_KEY` (`X-API-Key`) authentication and input validation as other endpoints.
3. **Lookalike-Domain Detection (`detector/lookalike_domains.py`):**
   - Adapted `dnstwist`'s fuzzing techniques (omission, repetition, transposition, hyphenation, QWERTY typos, ASCII/IDN homoglyphs, and combosquatting) for major Indian banks & payment apps (SBI, HDFC Bank, ICICI Bank, Axis Bank, Kotak, PNB, Bank of Baroda, Paytm, PhonePe, Google Pay, Razorpay, NPCI/BHIM, UIDAI, India Post).
   - Wired into `/check_url`, `/analyze_detailed`, and `/analyze_sms`.
4. **Chrome Extension "Check SMS" UI (`chrome_extension/popup.html`, `chrome_extension/popup.js`):**
   - Added a **Check SMS / Smishing** box inside the main popup view that calls `POST /analyze_sms` (with automatic `X-API-Key` attachment via `api_auth.js`) and displays the risk score, links, and reasons safely without breaking existing features.
5. **Demo & Tests (`demo/`, `tests/test_sms_and_lookalike.py`):**
   - [`demo/harmless_test_page.html`](demo/harmless_test_page.html): Safe local HTML test page.
   - [`demo/run_demo.py`](demo/run_demo.py): End-to-end demo script checking `/health`, a genuine bank SMS, a fake KYC SMS with a lookalike link, and the harmless test page.

### How to Run the Integrated Demo & Tests

```bash
# 1. Activate the virtual environment (Windows)
venv\Scripts\activate

# 2. (Optional) Configure PH_API_KEY in .env (never commit .env; copy from .env.example)
copy .env.example .env

# 3. Run the automated test suite
pytest -v

# 4. Run the standalone end-to-end hackathon demo
python demo/run_demo.py

# 5. Start the API server (for Chrome extension or live HTTP demo)
python api_server.py
```

To test the Chrome extension UI: open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, select `chrome_extension/`, and use the **Check SMS / Smishing** box in the popup.

---

## Kitsune Guard Floating Companion & `Shift+0` Inspect Mode

Kitsune Guard is a floating pixel-art fox companion (`chrome_extension/kitsune_overlay.js`, using 22 sprites in `chrome_extension/assets/kitsune_sprites/`) injected inside an isolated **Shadow DOM** on top of every page, plus a full Web Workbench served at `http://localhost:5000/`.

### 1. Using the Floating Fox
- **Drag & Position Memory:** Drag the fox anywhere on screen (switches to `hang` pose); its position, integer sprite size (`48px` / `96px` / `192px`), minimized state, and settings persist in `chrome.storage.local`.
- **Quick Menu:** Click or activate via keyboard (`Enter`/`Space` — plays `hop1 -> hop2 -> hop3`) to open its speech-bubble menu (**Check this page**, **Inspect link (`Shift+0`)**, **Check a link / cmd**, **Check selected text**, **Get report**, **Explain risk**, **Auto hover**, **Test mode**, and **Open chat**).
- **Minimize / Hide / Reduce Motion:** Use `–` to shrink Kitsune into a small pill, **Hide** to tuck it away (re-enable anytime under **Extension Popup → Settings → Show Floating Kitsune Companion**), or **RM** / **Reduce motion** (also respects OS `prefers-reduced-motion`) to keep static state sprites with no bobbing, blinking, shaking, or hopping.
- **Built-in Reaction Demo (`Test mode`):** Click **Test mode** in the menu to cycle through every fox state for 2 seconds each (`idle`, `stretch`, `yawn`, `sleep` + `zzz`, `click` hop, `scanning`, `safe`, `warning` + `?`, `danger` + `!`, `inspect` + magnifier, `offline` + `"I can't reach my brain"`, and `dragging` + `hang`). Also sleeps (`sleep` + `zzz`) after 2 minutes of inactivity and wakes with `yawn` on click or nearby cursor movement.

### 2. Inspect Mode (`Shift+0` Hotkey)
1. Press **`Shift+0`** anywhere on a page (automatically ignored while typing in inputs, textareas, or editable boxes). Press **`Escape`** or **`Shift+0`** again to exit.
2. Hover over links to highlight them with a crosshair cursor and fox hint.
3. Click any link — Kitsune **blocks the click before navigation** (so the page never loads or fetches the destination), sends **only the URL string** to your local PhishingHunter server, moves beside the link, and shows **Open anyway** (with a confirmation warning if risky), **Copy report**, **Block** (strikes through and disables the link), and **Details**.
4. Use the hint toggle to switch between **Check one link** (default, auto-exits after one link) and **Keep checking**.

### 3. Auto Hover Mode (Off by Default)
- Toggle **Auto hover** inside the fox menu. When enabled, hovering over a link for ~600 ms shows a small cached risk pill near the link, with per-page scan caps and rate-limit protection.

### 4. Text Commands (Chat Drawer & Bubble Menu)
- `test <url>` — check a URL and show verdict + lookalike alerts
- `sms <message>` — scan an SMS/message with India scam rules + link fusion
- `lookalike <domain or brand>` — check Indian bank typosquats / homoglyphs
- `get report` / `explain` / `health` — view the last report, ML feature weights, or backend status

### Privacy & Permissions Notes
- **Minimal Data Sent:** Kitsune Guard sends **only the inspected URL string or user-selected text** to your local PhishingHunter backend (`http://localhost:5000`). It **never** sends full page contents or HTML from the overlay, and **never** navigates to or pre-fetches inspected links.
- **No Hardcoded Keys & Existing MV3 Permissions:** All network calls route through `background.js` using `api_auth.js` (`X-API-Key` stored locally in `chrome.storage.local`). Zero extra permissions were added beyond PhishingHunter's existing Manifest V3 permissions (`activeTab`, `scripting`, `storage`, `notifications`, `tabs`, `webNavigation`).
- **Offline / Error State:** If the local backend is offline, times out, or rejects your key (`401`/`403`), Kitsune switches to a clear *"I can't reach my brain"* state rather than failing silently.

### Credits & Third-Party Licences

| Component | Upstream Repository | Licence | Location |
|---|---|---|---|
| Base URL/Email/Extension Platform | `rajamurugan77111-git/PhishingHunter` | MIT License | [LICENSE](LICENSE) |
| SMS Classifier & Training Pipeline | `Userunknown84/Spam-Detection-System` | MIT License | [THIRD_PARTY_LICENSES/Spam-Detection-System-MIT.txt](THIRD_PARTY_LICENSES/Spam-Detection-System-MIT.txt) |
| Lookalike-Domain Fuzzing Techniques | `elceef/dnstwist` (Copyright 2015–2023 Marcin Ulikowski) | Apache License 2.0 | [THIRD_PARTY_LICENSES/dnstwist-APACHE-2.0.txt](THIRD_PARTY_LICENSES/dnstwist-APACHE-2.0.txt) |

---

**Note:** this project is for educational and security purposes. Always be careful with
suspicious websites and emails, and never give personal information to unverified sources.
