# PhishingHunter & Kitsune Guard — Detailed 25-Screenshot Showcase & Feature Guide

This visual guide walks through every part of **PhishingHunter v2.1** and its **Kitsune Guard** security companion across **25 live screenshots**, organized by workspace:

1. **Part I — Web Threat Workbench** (`10` screenshots: `1–10`)
2. **Part II — Chrome Extension Popup** (`5` screenshots: `11–15`)
3. **Part III — Floating Kitsune Guard Fox & Sprite Reactions** (`8` screenshots: `16–23`)
4. **Part IV — Transcript Chat Windows** (`2` screenshots: `24–25`)

---

## Part I — Web Threat Workbench (`http://localhost:5000/`)

The standalone browser workbench pairs a CLI-inspired dark/light interface with a **6-layer Flask detection API**, **Explainable AI**, and **live session tracking**.

### 1. Fresh Workbench, Empty State & `X-API-Key` Config Drawer
At startup, the top `┌─ KITSUNE GUARD ─┐` banner displays your pixel fox sprite inside an orange square frame alongside live backend health (`Online · 6 layers`), model accuracy (`97.1%`), API-key status (`Key: Open` or `Configured`), theme toggle, and session counters. Clicking `[ API Key ]` reveals the collapsible `X-API-Key` configuration bar when `PH_API_KEY` protection is enabled on the server.

![01 - Workbench Empty State & API Key Drawer](images/shot_sc16_workbench_empty_apikey.png)

---

### 2. High-Risk Lookalike URL Transcript (Dark Theme Default)
Pasting a link (or clicking a quick preset like **SBI KYC Spoof**) produces a structured transcript output rather than rounded cards: `● Analyzing URL`, indented `└ Verdict` and `└ Summary` lines, a monochrome-safe **text risk bar** (`RISK [█████████-] 88% HIGH`), an explicit impersonation callout, terminal-key export/feedback buttons (`[ Copy .md ]`, `[ Download .md ]`), and the fox sprite reacting immediately (`shocked`).

![02 - Workbench URL Threat Scan Dark Theme](images/shot_term1_workbench_dark.png)

---

### 3. Light Theme & Keyboard Shortcuts Panel (`?`)
Pressing `Alt+T` (or clicking `[ Theme: Light ]`) switches to warm paper `#FAF9F5` with high-contrast burnt orange `#B5542F`. Pressing `?` (or clicking `? for shortcuts` in the bottom footer) opens the boxed `┌─ SHORTCUTS ─┐` reference panel listing `Ctrl+Enter`, `Alt+T`, `Ctrl+Shift+H`, `Shift+0`, `?`, and `Esc`.

![03 - Workbench Light Theme & Keyboard Shortcuts](images/shot_term1_workbench_light.png)

---

### 4. Official Domain Verification (`SAFE` Verdict)
Verified official bank websites like `https://www.hdfcbank.com/` clear threat thresholds cleanly (`SAFE · 15%`), lighting up the green risk bar and green `[✓] PASS:` signals while storing the check inside the right-hand **Session Ledger**.

![04 - Official Domain Safe Verdict](images/shot_sc17_workbench_safe_url.png)

---

### 5. Detection Signals & Explainable AI Log-Odds Attribution (`/explain_url`)
Every rule hit prints one per line with text prefixes (`[!] RISK:`, `[✓] PASS:`, `[i] NOTE:`) so status is never conveyed by colour alone. Below it, the XAI box displays the exact logistic-regression feature weights driving the prediction toward phishing (`+` red) or legitimate (`-` green).

![05 - Prefixed Signals & XAI Attribution](images/shot_term5_workbench_xai_layers.png)

---

### 6. Multi-Layer Detection Matrix & Recommended Actions
Scrolling further reveals the lexical URL telemetry chips (`host_entropy`, `n_hyphens_host`, `suspicious_words`, etc.), individual layer risk percentages (`Basic Validation`, `Feature Analysis`, `Content Analysis`, `ML Classification`), ensemble consensus, and remediation advice (including India's **1930** National Cybercrime Helpline notice for active threats).

![06 - Multi-Layer Matrix & Lexical Breakdown](images/shot_sc20_workbench_layers_matrix.png)

---

### 7. SMS / Smishing Fusion Analyzer (`[ SMS ]` Tab)
Detects urgent KYC suspension threats, electricity disconnect scares, OTP/PAN phishing text, and fake UPI collect lures while automatically extracting embedded URLs for joint ML + lookalike scoring (`CRITICAL 100%`).

![07 - SMS Smishing Transcript](images/shot_sc18_workbench_sms_scan.png)

---

### 8. Email Phishing Inspection (`[ Email ]` Tab)
Checks **Sender address**, **Subject line**, and **Email body** together against domain suspicion checks, urgency/credential-harvesting heuristics, and ML text patterns (`54% HIGH`).

![08 - Email Check Transcript](images/shot_sc19_workbench_email_scan.png)

---

### 9. Indian Bank Brand Lookalike Radar (`[ Radar ]` Tab)
Typing a protected brand keyword (e.g. `sbi`, `hdfc`, `phonepe`, `paytm`) lists its official verified domains alongside **51+ typosquat & Unicode homoglyph permutations** (`sbl.co.in`, Cyrillic character swaps, combosquats) so defenders can spot impersonations proactively.

![09 - Brand Lookalike Radar Output](images/shot_term6_workbench_radar.png)

---

### 10. Workbench Terminal Chat Drawer (`[ Ask Kitsune ]`)
Clicking `[ Ask Kitsune ]`, pressing `Ctrl+Shift+H`, or clicking the square floating pixel fox opens the live command drawer (`get report`, `explain`, `test <url>`, `sms <text>`, `lookalike <domain>`, `health`) formatted as a strict CLI transcript with a bottom server/theme footer.

![10 - Workbench Transcript Chat Drawer](images/shot_term4_workbench_chat_dark.png)

---

## Part II — Chrome Extension Popup

All extension popup tabs live inside a single square, flat, monospace popup (`popup.css` + `popup.html`) with a `[ Theme: Dark / Light ]` switcher and your pixel fox badge.

### 11. Active Tab Scan & Built-in SMS Checker (Dark Default)
Shows real-time protection toggle status, safely handles non-HTTP system/extension tabs, and embeds an offline-safe SMS scanner printing `● [!] CRITICAL (SMISHING)`, `RISK [██████████]`, extracted links (`└ Links found:`), and `[!] RISK:` lines.

![11 - Extension Popup Scan & SMS Check](images/shot_term2_popup_dark.png)

---

### 12. Popup Email Analysis Tab (`[ EMAIL ]`)
Allows scanning suspicious emails directly from any open webmail tab (`[ Grab Page Email ]`), quick pattern checks (`[ Quick Check ]`), or full AI email inspection (`[ Analyze Email ]`), with clean error diagnostics when an endpoint check fails.

![12 - Extension Popup Email Tab](images/shot_sc21_popup_email_tab.png)

---

### 13. Popup Session Stats & History (`[ HISTORY ]`)
Summarizes **Total Scans**, **Threats Blocked**, **Safe Sites**, **Last Scan**, and per-URL / per-Email inspection history cards.

![13 - Extension Popup History Tab](images/shot_term7_popup_history.png)

---

### 14. Popup Settings & `X-API-Key` Management (Light Theme)
Lets users configure and verify their local `PH_API_KEY`, toggle **Show Floating Kitsune Companion**, switch light/dark popup themes, and control real-time scanning, download checks, and alert notifications using crisp square toggles.

![14 - Extension Popup Settings Light Theme](images/shot_term2_popup_settings_light.png)

---

### 15. Popup Help & Shortcuts (`[ HELP ]`)
Built-in quick reference explaining `Shift+0` in-page inspection, fox menu controls, and version metadata.

![15 - Extension Popup Help Tab](images/shot_sc22_popup_help_tab.png)

---

## Part III — Floating Kitsune Guard Fox & Sprite Overlay (On Any Webpage)

Injected inside an isolated **Shadow DOM**, the floating pixel fox replaces older SVG artwork with **22 `96x96` pixel sprites**, a **single 60ms master timer loop** (paused on hidden tabs), open-eye blinking, 2-minute sleep/wake, props, `aria-live` announcements, and strict state priorities.

### 16. Square Fox Frame & Terminal Quick Menu
Clicking (or `Tab` + `Enter`/`Space` — triggering the `hop1 -> hop2 -> hop3` bounce) opens the bordered square menu with a small square pointer, integer sizes (`[48px]`, `[96px]`, `[192px]`), `[ Reduce motion: OFF ]`, `[D]`/`[L]` theme switcher, `[ Auto hover ]`, **Test mode**, and `[ Open chat ]`.

![16 - Floating Kitsune Quick Menu](images/shot_term3_fox_menu_dark.png)

---

### 17. `Shift+0` Inspect Mode Transcript (`shocked` + `!` Alert Bubble)
Activating Inspect Mode swaps the cursor to a crosshair. Clicking any webpage link blocks navigation, sends **only the URL** to the local engine, moves the fox beside the link, and prints the transcript verdict + `[ Open anyway ]` / `[ Block ]` keys.

![17 - Inspect Mode Verdict & Shocked Prop](images/shot_term3_fox_verdict_dark.png)

---

### 18. Permission-Style Numbered Confirmation Prompt
Clicking `[ Open anyway ]` on a risky link replaces native browser `confirm()` popups with a boxed keyboard menu (`❯ 1. No, keep it blocked` default, `2. Open once`, `3. Copy link instead`), navigable with `ArrowUp`/`ArrowDown`, `1`/`2`/`3`, `Enter`, and `Esc`.

![18 - Boxed Keyboard Confirmation Prompt](images/shot_term3_fox_confirm_dark.png)

---

### 19. Inspect Mode Idle Pose (`alert` + `magnifier` Prop)
Shown when `Shift+0` Inspect Mode is active and ready for the user to click a link (`32px` magnifier positioned beside the front paw via `PROP_OFFSETS`).

![19 - Kitsune Inspect Alert + Magnifier](images/shot_sprites_inspect.png)

---

### 20. Warning Reaction (`worried` + `bubble_question` Prop)
Triggered on moderate suspicion (`SUSPICIOUS`), showing worried open eyes (which continue blinking naturally) and the `?` thought bubble above and right of the head.

![20 - Kitsune Warning Worried + Question Prop](images/shot_sc23_fox_warning_test.png)

---

### 21. Danger Reaction (`shocked` + `bubble_alert` Prop + Micro-Shake)
Triggered on high/critical verdicts (`>= 80%` risk or confirmed lookalike), playing a non-flashing `360ms` micro-shake (disabled under Reduce Motion) alongside the `!` alert prop and `aria-live` announcement.

![21 - Kitsune Danger Test Mode Reaction](images/shot_sc24_fox_danger_shake.png)

---

### 22. 2-Minute Inactivity Sleep (`sleep` + `zzz` Prop) & Wake
After 2 minutes without interaction, idle bobbing pauses and Kitsune curls up to sleep with the `zzz` prop. Moving the mouse near the fox or clicking wakes it with a `yawn` back to `idle`.

![22 - Kitsune Sleep State + Zzz Prop](images/shot_sprites_sleep.png)

---

### 23. Offline / Unreachable (`dizzy`) & Dragging (`hang`) Reactions
When the backend is stopped (`offline`), Kitsune shows `dizzy` + `"I can't reach my brain"`. While dragging (`dragging`, highest priority in `STATE_PRIORITY`), it switches to `hang` and persists its dropped `(x, y)` coordinates in `chrome.storage.local`.

````carousel
![23a - Offline State Dizzy](images/shot_sprites_offline.png)
<!-- slide -->
![23b - Dragging State Hang](images/shot_sc25_fox_drag_hang.png)
````

---

## Part IV — Overlay Secondary Chat & System Architecture Highlights

### 24. In-Page Overlay Transcript Chat Window
Opened from `[ Open chat ]` right on any webpage — supports `get report`, `explain`, `lookalike <domain>`, `sms <text>`, `test <url>`, and `health` in the same CLI `>` / `●` / `└` transcript layout as the Workbench drawer.

![24 - Extension Overlay Secondary Transcript Chat](images/shot_term4_ext_chat_dark.png)

---

### 25. End-to-End Flow Verification Summary (`[ HELP ]` & Telemetry Overview)
Combined with **Screenshot 1**–**24**, the **Test mode (`2s` per state)** reaction cycle visually demonstrates every state reaction back-to-back without needing manual triggers, while backend security tests verify `X-API-Key` isolation on `/check`, `/explain_url`, `/analyze_sms`, `/analyze_email`, and `/lookalike_check`.

---

## Quick Feature Matrix: What PhishingHunter Can Do

| Capability | Where to Access | What It Does |
| :--- | :--- | :--- |
| **6-Layer URL & Webpage Scan** | Workbench `[ URL ]`, Popup `[ SCAN ]`, Kitsune `[ Check page ]` | Scores URLs (`0–100%`) using lexical heuristics, SSL/DNS checks, HTML/content rules, and an ensemble ML classifier |
| **Explainable AI (`XAI`)** | Automatically in Workbench URL scans & Kitsune `[ Details ]` | Displays exact log-odds weight (`+` risk / `-` safe) for every URL token and lexical signal |
| **Indian Bank Lookalike Radar** | Workbench `[ Radar ]`, Chat `lookalike <brand>` | Detects homoglyphs (`sbl.co.in`), Cyrillic spoofs, and combosquatting across major Indian banks & UPI brands (`51+` variants) |
| **SMS & Smishing Scanner** | Workbench `[ SMS ]`, Popup SMS box, Chat `sms <text>` | Flags urgent KYC freeze, power-cut scams, OTP harvesting, and extracts embedded URLs for joint analysis |
| **Email Phishing Analyzer** | Workbench `[ Email ]`, Popup `[ EMAIL ]` tab | Evaluates sender domain anomalies, urgency subjects, social-engineering copy, and risky links |
| **`Shift+0` Link Inspect Shield** | Press `Shift+0` on any webpage or Kitsune `[ Inspect Shift+0 ]` | Intercepts link clicks **before navigation**, checks only the URL, offers `[ Block ]` strike-through or safe `1/2/3` confirmation |
| **Interactive Transcript Chat** | Workbench `[ Ask Kitsune ]` (`Ctrl+Shift+H`) & Overlay `[ Open chat ]` | Conversational CLI command runner (`test`, `sms`, `lookalike`, `get report`, `explain`, `health`) + Markdown `.md` export |
| **Accessible Pixel Companion** | Floating Kitsune Fox on webpages | 22 sprites, open-eye blinking, 2m sleep/wake, props, **2s-per-state Test mode**, `48/96/192` integer sizes, `aria-live`, **Reduce Motion** |
