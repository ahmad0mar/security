/* PhishingHunter — Kitsune Guard Floating Desktop Companion (Feature 1)
 * Shadow DOM isolated floating mascot overlay for Chrome Manifest V3.
 * Sends ONLY the URL or user-selected text to background.js (never full page HTML).
 */
(() => {
  'use strict';

  if (window !== window.top) return;
  if (window.__phKitsuneOverlayLoaded) return;
  window.__phKitsuneOverlayLoaded = true;

  const PREFS_KEY = 'kitsunePrefs';
  const HOST_ID = 'ph-kitsune-guard-host';

  const AUTO_HOVER_DELAY_MS = 600;
  const AUTO_SCAN_CAP = 20;
  const AUTO_COOLDOWN_MS = 900;

  const VALID_SPRITE_SIZES = [40, 48, 64];
  const SPRITE_NAMES = [
    'idle', 'typing1', 'typing2', 'stretch', 'yawn', 'sleep',
    'hop1', 'hop2', 'hop3', 'hang', 'alert', 'worried',
    'shocked', 'dizzy', 'happy', 'laptop_open', 'laptop_closed',
    'magnifier', 'shield', 'zzz', 'bubble_alert', 'bubble_question',
  ];

  const MASTER_TICK_MS = 60;
  const BLINK_DURATION_MS = 120;
  const BLINK_MIN_MS = 2000;
  const BLINK_MAX_MS = 6000;
  const IDLE_VARIETY_MIN_MS = 20000;
  const IDLE_VARIETY_MAX_MS = 40000;
  const IDLE_VARIETY_HOLD_MS = 1300;
  const SLEEP_IDLE_MS = 120000; // 2 minutes
  const WAKE_YAWN_MS = 900;
  const WAKE_PROXIMITY_PX = 120;
  const CLICK_HOP_FRAME_MS = 120;
  const SCAN_FRAME_MS = 300;
  const SAFE_HOLD_MS = 3200;
  const TEST_MODE_STEP_MS = 2000;

  // Per-pose eye coordinates measured on 96x96 sprites (only open-eye poses blink)
  const EYE_POSITIONS = {
    idle: { left: { x: 31, y: 59, w: 5, h: 3 }, right: { x: 47, y: 59, w: 5, h: 3 } },
    alert: { left: { x: 37, y: 52, w: 5, h: 3 }, right: { x: 49, y: 52, w: 5, h: 3 } },
    worried: { left: { x: 27, y: 58, w: 6, h: 3 }, right: { x: 43, y: 58, w: 6, h: 3 } },
    hop1: { left: { x: 20, y: 60, w: 5, h: 3 }, right: { x: 35, y: 60, w: 5, h: 3 } },
    hop3: { left: { x: 20, y: 56, w: 5, h: 3 }, right: { x: 36, y: 56, w: 5, h: 3 } },
  };

  // Tunable prop offsets (base values at 96px fox size; auto-scaled for 48 / 96 / 192)
  const PROP_OFFSETS = {
    bubble_alert: { top: -12, right: -10, size: 32, alt: 'High risk danger alert bubble' },
    bubble_question: { top: -12, right: -10, size: 32, alt: 'Caution warning question bubble' },
    magnifier: { bottom: 0, left: -12, size: 32, alt: 'Link inspection magnifier' },
    zzz: { top: -14, right: 6, size: 32, alt: 'Sleeping Zzz icon' },
  };

  // Strict priority order (higher number wins; lower never overwrites higher)
  const STATE_PRIORITY = {
    dragging: 90,
    danger: 80,
    warning: 70,
    offline: 60,
    inspect: 50,
    scanning: 40,
    click: 30,
    safe: 20,
    idle: 10,
  };

  const DEFAULT_PREFS = {
    x: null,
    y: null,
    spriteSize: 48,
    minimized: false,
    hidden: false,
    inspectKeepChecking: false,
    autoMode: false,
    autoPageScan: true,
    theme: 'dark',
    reduceMotion: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };

  const state = {
    prefs: { ...DEFAULT_PREFS },
    foxState: 'idle',
    currentPose: 'idle',
    idleMode: 'rest', // 'rest' | 'stretch' | 'yawn' | 'sleep' | 'wake_yawn'
    idleVarietyUntil: 0,
    nextIdleVarietyAt: Date.now() + 25000,
    lastIdleVarietyPose: '',
    lastInteractionAt: Date.now(),
    stickyOutcome: null, // { state: 'danger'|'warning'|'offline', note: string } | null
    masterTimer: null,
    pausedAt: 0,
    scanNextAt: 0,
    safeExpiresAt: 0,
    scanFrameIndex: 0,
    clickStep: 0,
    clickNextAt: 0,
    clickDoneAction: null,
    blinkActive: false,
    blinkEndsAt: 0,
    blinkDoublePending: false,
    nextBlinkAt: Date.now() + 2600,
    currentProp: '',
    lastAnnouncement: '',
    preloadedUrls: new Map(),
    failedSprites: new Set(),
    view: 'closed', // 'closed' | 'menu' | 'inspectHint' | 'linkPrompt' | 'verdict' | 'details' | 'chat' | 'error'
    inspectMode: false,
    hoveredLink: null,
    urlCache: new Map(),
    autoScanCount: 0,
    lastAutoApiAt: 0,
    autoPausedReason: null,
    autoTimer: null,
    autoHideTimer: null,
    autoCurrentLink: null,
    demoActive: false,
    demoStepIndex: 0,
    demoNextAt: 0,
    lastRecord: null,
    headNotice: null, // { text: string, tone: 'scanning'|'safe'|'warning'|'danger'|'offline', url: string }
    headNoticeDismissedUrl: '',
    lastAutoScannedUrl: '',
    autoPageTimer: null,
    chatLog: [],
    dragging: false,
    dragStart: null,
  };

  // --- Safe DOM & Storage Helpers ---
  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else node.setAttribute(k, String(v));
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child === null || child === undefined) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function loadPrefs() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([PREFS_KEY], (res) => {
          const saved = (res && res[PREFS_KEY]) || {};
          resolve({ ...DEFAULT_PREFS, ...saved });
        });
      } catch {
        resolve({ ...DEFAULT_PREFS });
      }
    });
  }

  function savePrefs(patch) {
    state.prefs = { ...state.prefs, ...patch };
    try {
      chrome.storage.local.set({ [PREFS_KEY]: state.prefs });
    } catch {
      // Ignore storage errors on restricted contexts
    }
  }

  function sendBgMessage(payload) {
    return new Promise((resolve) => {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) {
        resolve({
          ok: false,
          errorType: 'offline',
          error: 'Extension was updated or reloaded — refresh this page (Ctrl+R) and try again.',
        });
        return;
      }
      try {
        chrome.runtime.sendMessage(payload, (response) => {
          if (chrome.runtime.lastError) {
            const msg = String(chrome.runtime.lastError.message || '');
            const invalidated = /invalidated/i.test(msg);
            resolve({
              ok: false,
              errorType: 'offline',
              error: invalidated
                ? 'Extension was updated or reloaded — refresh this page (Ctrl+R) and try again.'
                : "I can't reach my brain — extension background worker unavailable.",
            });
            return;
          }
          resolve(
            response || {
              ok: false,
              errorType: 'offline',
              error: "I can't reach my brain — no response from extension service.",
            }
          );
        });
      } catch (err) {
        const msg = String(err && err.message ? err.message : '');
        const invalidated = /invalidated/i.test(msg) || !chrome?.runtime?.id;
        resolve({
          ok: false,
          errorType: 'offline',
          error: invalidated
            ? 'Extension was updated or reloaded — refresh this page (Ctrl+R) and try again.'
            : "I can't reach my brain — messaging blocked on this page.",
        });
      }
    });
  }

  // --- Pixel Sprite Preloading & Safe Fallback ---
  function getSpriteUrl(name) {
    const clean = SPRITE_NAMES.includes(name) ? name : 'idle';
    try {
      return chrome.runtime.getURL(`assets/kitsune_sprites/${clean}.png`);
    } catch {
      return '';
    }
  }

  function resolveSpriteUrl(name) {
    if (!SPRITE_NAMES.includes(name) || state.failedSprites.has(name)) {
      return state.preloadedUrls.get('idle') || getSpriteUrl('idle');
    }
    return state.preloadedUrls.get(name) || getSpriteUrl(name);
  }

  function preloadAllSprites() {
    for (const name of SPRITE_NAMES) {
      const url = getSpriteUrl(name);
      state.preloadedUrls.set(name, url);
      const img = new Image();
      img.onload = () => {
        state.failedSprites.delete(name);
      };
      img.onerror = () => {
        state.failedSprites.add(name);
        console.error('[Kitsune] Failed to load sprite:', name, url);
        if (state.currentPose === name && name !== 'idle') {
          applyPoseSprite('idle');
        }
      };
      img.src = url;
    }
  }

  function getSpriteSize() {
    return 48;
  }

  // --- Scoped Shadow DOM Styles ---
  const SHADOW_CSS = `
    :host {
      all: initial;
      position: fixed;
      top: 0;
      left: 0;
      z-index: 2147483645;
      pointer-events: none;
      --font-mono: ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace;
      font-family: var(--font-mono);
      --radius: 4px;
      --shadow-key: none;
      --bg: #FAF9F5;
      --surface: #FFFFFF;
      --muted-bg: #EFECE3;
      --border: #C2BCB0;
      --border-strong: #6E6A61;
      --text: #1A1917;
      --text-muted: #6A665E;
      --accent: #B5542F;
      --accent-hover: #964222;
      --accent-contrast: #FFFFFF;
      --safe: #156A3E;
      --safe-bg: #ECFDF3;
      --warn: #9A4809;
      --warn-bg: #FFFBEB;
      --danger: #B91C1C;
      --danger-bg: #FEF2F2;
      --info: #0E5A8A;
    }
    :host([data-theme="dark"]) {
      --bg: #1A1918;
      --surface: #22201E;
      --muted-bg: #2B2825;
      --border: #3D3832;
      --border-strong: #6B645A;
      --text: #F2EFE9;
      --text-muted: #8C857B;
      --accent: #D97757;
      --accent-hover: #E68D70;
      --accent-contrast: #1A1918;
      --safe: #4ADE80;
      --safe-bg: rgba(74, 222, 128, 0.12);
      --warn: #FBBF24;
      --warn-bg: rgba(251, 191, 36, 0.12);
      --danger: #F87171;
      --danger-bg: rgba(248, 113, 113, 0.12);
      --info: #38BDF8;
    }
    *, *::before, *::after { box-sizing: border-box; border-radius: var(--radius); }
    [hidden] { display: none !important; }

    .wrap {
      position: fixed;
      pointer-events: none;
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 13px;
      line-height: 1.5;
    }

    .wrap[data-reduce-motion="true"] *,
    .wrap[data-reduce-motion="true"] *::before,
    .wrap[data-reduce-motion="true"] *::after {
      animation: none !important;
      transition: none !important;
    }

    @media (prefers-reduced-motion: reduce) {
      .wrap *, .wrap *::before, .wrap *::after {
        animation: none !important;
        transition: none !important;
      }
    }

    .pet-btn {
      pointer-events: auto;
      min-width: 48px;
      min-height: 48px;
      border: none;
      background: transparent;
      box-shadow: none;
      cursor: grab;
      display: grid;
      place-items: center;
      padding: 0;
      position: relative;
      touch-action: none;
    }
    .pet-btn:hover { opacity: 0.92; background: transparent; border: none; }
    .pet-btn:active { cursor: grabbing; opacity: 0.85; }
    .pet-btn:focus-visible, button:focus-visible, input:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .pet-btn.minimized {
      min-width: 0;
      width: auto;
      height: 32px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      box-shadow: none;
      padding: 0 8px 0 5px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--text);
    }
    .pet-btn.minimized .mascot-slot { width: 24px; height: 24px; }
    .pet-btn.minimized .fox-sprite { width: 24px; height: 24px; }

    .mascot-slot {
      position: relative;
      display: grid;
      place-items: center;
      line-height: 0;
    }

    .fox-sprite {
      display: block;
      image-rendering: pixelated;
      image-rendering: crisp-edges;
      user-select: none;
      -webkit-user-drag: none;
    }

    .wrap[data-state="idle"][data-idle-mode="rest"] .fox-sprite {
      animation: kitsuneBob 1.6s steps(2, end) infinite;
    }
    .wrap[data-state="danger"] .fox-sprite {
      animation: kitsuneShake 0.36s steps(4, end) 1;
    }

    .blink-eye {
      position: absolute;
      background: #231914;
      pointer-events: none;
      z-index: 2;
    }

    .prop-sprite {
      position: absolute;
      image-rendering: pixelated;
      image-rendering: crisp-edges;
      pointer-events: none;
      user-select: none;
      -webkit-user-drag: none;
      z-index: 3;
    }

    .head-note {
      position: absolute;
      right: 0;
      bottom: calc(100% + 6px);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 240px;
      white-space: nowrap;
      background: var(--bg);
      border: 1px solid var(--border-strong);
      border-radius: 999px;
      padding: 3px 6px 3px 9px;
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text);
      pointer-events: auto;
      z-index: 4;
      animation: kitsuneNotePop 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .head-note[data-tone="scanning"] { border-color: var(--accent); color: var(--text); }
    .head-note[data-tone="safe"] { background: var(--bg); border-color: var(--safe); color: var(--safe); }
    .head-note[data-tone="warning"] { background: var(--bg); border-color: var(--warn); color: var(--warn); }
    .head-note[data-tone="danger"],
    .head-note[data-tone="offline"] { background: var(--bg); border-color: var(--danger); color: var(--danger); }
    .head-note-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
      flex-shrink: 0;
    }
    .head-note[data-tone="scanning"] .head-note-dot {
      background: var(--accent);
      animation: kitsuneDotPulse 1s ease-in-out infinite;
    }
    .head-note-open {
      border: none;
      background: transparent;
      color: inherit;
      font: inherit;
      padding: 0;
      margin: 0;
      cursor: pointer;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 196px;
      text-align: left;
    }
    .head-note-open:hover { text-decoration: underline; }
    .head-note-close {
      border: none;
      background: transparent;
      color: var(--text-muted);
      font-family: inherit;
      font-size: 12px;
      line-height: 1;
      width: 16px;
      height: 16px;
      padding: 0;
      cursor: pointer;
      display: grid;
      place-items: center;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .head-note-close:hover { color: var(--text); background: var(--surface); }

    @keyframes kitsuneNotePop {
      from { opacity: 0; transform: translateY(4px) scale(0.96); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes kitsuneDotPulse {
      0%, 100% { opacity: 0.35; }
      50% { opacity: 1; }
    }

    .sr-live {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    @keyframes kitsuneBob {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-2px); }
    }
    @keyframes kitsuneShake {
      0%, 100% { transform: translateX(0); }
      25% { transform: translateX(-3px); }
      50% { transform: translateX(3px); }
      75% { transform: translateX(-2px); }
    }

    .mood-dot { display: none !important; }

    .bubble {
      pointer-events: auto;
      position: absolute;
      width: 268px;
      max-width: calc(100vw - 24px);
      background: var(--bg);
      border: 1px solid var(--border-strong);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 12px;
      box-shadow: none;
    }

    .bubble-pointer {
      display: none;
    }

    .bubble-header {
      padding: 6px 8px;
      background: var(--surface);
      border-bottom: 1px solid var(--border-strong);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .bubble-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }
    .bubble-title {
      font-weight: 700;
      font-size: 12px;
      color: var(--accent);
    }
    .bubble-subtitle {
      font-size: 11.5px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .header-btns {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .icon-btn {
      min-width: 22px;
      height: 22px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--text-muted);
      cursor: pointer;
      display: grid;
      place-items: center;
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 700;
      padding: 0 4px;
    }
    .icon-btn:hover { border-color: var(--accent); color: var(--accent); }
    .icon-btn[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); background: var(--surface); }

    .bubble-body {
      padding: 8px;
      max-height: 220px;
      overflow-y: auto;
    }

    .menu-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 5px;
    }
    .menu-btn {
      min-width: 0;
      min-height: 28px;
      padding: 4px 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      display: flex;
      align-items: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      box-shadow: none;
    }
    .menu-btn:hover { border-color: var(--accent); color: var(--accent); }
    .menu-btn:active { opacity: 0.85; }
    .menu-btn.accent {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-contrast);
      box-shadow: none;
    }
    .menu-btn.accent:hover { background: var(--accent-hover); color: var(--accent-contrast); }

    .transcript-line {
      display: flex;
      align-items: baseline;
      gap: 5px;
      margin-bottom: 3px;
      word-break: break-all;
      font-size: 12px;
    }
    .t-bullet { color: var(--accent); font-weight: 700; }
    .t-branch { color: var(--text-muted); }

    .risk-text-bar {
      margin: 4px 0 6px;
      padding: 4px 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 700;
    }
    .risk-text-bar.safe { color: var(--safe); border-color: var(--safe); }
    .risk-text-bar.warning { color: var(--warn); border-color: var(--warn); }
    .risk-text-bar.danger { color: var(--danger); border-color: var(--danger); }

    .verdict-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 4px;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 5px;
      border: 1px solid currentColor;
      font-size: 11.5px;
      font-weight: 700;
    }
    .badge.safe { background: var(--safe-bg); color: var(--safe); }
    .badge.warning { background: var(--warn-bg); color: var(--warn); }
    .badge.danger { background: var(--danger-bg); color: var(--danger); }
    .badge.offline { background: var(--muted-bg); color: var(--text-muted); }

    .score-pill {
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text);
    }

    .target-line {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
      word-break: break-all;
      background: var(--surface);
      border: 1px solid var(--border);
      padding: 4px 6px;
      margin-bottom: 6px;
    }

    .lookalike-box {
      padding: 4px 6px;
      background: var(--danger-bg);
      border: 1px solid var(--danger);
      color: var(--danger);
      font-size: 11.5px;
      font-weight: 600;
      margin-bottom: 6px;
    }

    .reasons-list {
      list-style: none;
      margin: 0 0 6px;
      padding: 0;
      font-size: 11.5px;
      color: var(--text);
    }
    .reasons-list li + li { margin-top: 3px; }
    .sig-prefix { font-weight: 700; margin-right: 4px; }
    .sig-risk { color: var(--danger); }
    .sig-safe { color: var(--safe); }
    .sig-info { color: var(--info); }

    .action-row {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .small-btn {
      min-height: 26px;
      padding: 2px 8px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: none;
    }
    .small-btn:hover { border-color: var(--accent); color: var(--accent); }
    .small-btn:active { opacity: 0.85; }
    .small-btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast); box-shadow: none; }
    .small-btn.primary:hover { background: var(--accent-hover); color: var(--accent-contrast); }

    .prompt-form {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .text-input {
      width: 100%;
      min-height: 36px;
      padding: 6px 8px;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 13px;
    }
    .text-input:focus { border-color: var(--accent); outline: none; }

    /* Boxed Numbered Confirmation Prompt (Rule 12) */
    .confirm-box {
      border: 1px solid var(--warn);
      background: var(--surface);
      padding: 10px;
    }
    .confirm-q {
      font-weight: 700;
      color: var(--text);
      margin-bottom: 8px;
    }
    .confirm-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
      margin-bottom: 8px;
    }
    .confirm-opt {
      width: 100%;
      text-align: left;
      padding: 5px 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .confirm-opt.selected {
      border-color: var(--accent);
      color: var(--accent);
      background: var(--surface);
    }

    .xai-block {
      margin-bottom: 6px;
      padding: 6px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .xai-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 4px;
    }
    .xai-item {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      font-family: var(--font-mono);
      font-size: 11.5px;
      padding: 2px 0;
    }
    .xai-val-risk { color: var(--danger); font-weight: 700; }
    .xai-val-safe { color: var(--safe); font-weight: 700; }

    .tech-details {
      margin: 4px 0 6px;
      border: 1px solid var(--border);
      padding: 4px 6px;
      background: var(--surface);
      font-size: 11.5px;
    }
    .tech-details summary {
      cursor: pointer;
      color: var(--text-muted);
      font-weight: 600;
    }

    .bubble.deep-mode {
      width: 336px;
    }
    .bubble.deep-mode .bubble-body {
      max-height: 315px;
    }
    .deep-section {
      border-top: 1px solid var(--border);
      padding-top: 6px;
      margin-top: 6px;
    }
    .deep-h {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 3px;
    }
    .deep-p {
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--text);
      margin: 0 0 4px;
    }
    .deep-list {
      margin: 0 0 4px 14px;
      padding: 0;
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--text);
    }
    .deep-list li + li { margin-top: 3px; }
    .ocr-preview {
      font-size: 11px;
      color: var(--text-muted);
      background: var(--bg);
      border: 1px solid var(--border);
      padding: 5px 6px;
      max-height: 68px;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-word;
      margin-bottom: 4px;
    }

    /* Transcript-Style Secondary Chat Window (Screen 4) */
    .chat-log {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 135px;
      overflow-y: auto;
      padding: 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      margin-bottom: 6px;
    }
    .chat-msg {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 13px;
      word-break: break-word;
    }
    .chat-line {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .chat-marker {
      color: var(--accent);
      font-weight: 700;
      flex-shrink: 0;
    }
    .chat-msg.user .chat-text { font-weight: 600; color: var(--text); }
    .chat-msg.bot .chat-text { color: var(--text); }
    .chat-branch {
      display: flex;
      align-items: baseline;
      gap: 6px;
      padding-left: 14px;
      color: var(--text-muted);
      font-size: 13px;
    }
    .chat-form { display: flex; gap: 6px; align-items: stretch; }
    .chat-prompt-box {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      padding: 0 8px;
    }
    .chat-prompt-box:focus-within { border-color: var(--accent); }
    .chat-prompt-box .text-input {
      border: none;
      background: transparent;
      padding: 4px 0;
      min-height: 32px;
    }
    .chat-footer {
      margin-top: 8px;
      border-top: 1px dashed var(--border);
      padding-top: 6px;
      font-size: 13px;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }

    .footer-note {
      margin-top: 8px;
      border-top: 1px dashed var(--border);
      padding-top: 6px;
      font-size: 13px;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
    }

    .hover-ring {
      position: fixed;
      pointer-events: none;
      border: 2px solid var(--accent);
      background: rgba(217, 119, 87, 0.14);
      z-index: 2147483644;
    }

    .hint-box {
      padding: 8px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 13px;
      margin-bottom: 8px;
    }

    .small-btn.danger-outline {
      border-color: var(--danger);
      color: var(--danger);
      background: var(--danger-bg);
    }
    .small-btn.danger-outline:hover {
      color: var(--accent-contrast);
      background: var(--danger);
    }

    .auto-badge {
      position: fixed;
      pointer-events: none;
      z-index: 2147483644;
      padding: 3px 8px;
      font-family: var(--font-mono);
      font-size: 13px;
      font-weight: 700;
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border-strong);
      white-space: nowrap;
      max-width: 280px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .auto-badge.safe { background: var(--safe-bg); color: var(--safe); border-color: var(--safe); }
    .auto-badge.warning { background: var(--warn-bg); color: var(--warn); border-color: var(--warn); }
    .auto-badge.danger { background: var(--danger-bg); color: var(--danger); border-color: var(--danger); }
    .auto-badge.offline { background: var(--muted-bg); color: var(--text-muted); border-color: var(--border-strong); }
  `;

  // --- Mount Shadow Root ---
  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = SHADOW_CSS;
  shadow.appendChild(styleEl);

  const wrap = el('div', { className: 'wrap', 'data-state': 'idle', 'data-idle-mode': 'rest' });
  const petBtn = el('button', {
    type: 'button',
    className: 'pet-btn',
    'aria-label': 'Kitsune Guard security companion — click for quick menu or drag to move',
    'aria-expanded': 'false',
  });
  const foxSpriteImg = el('img', {
    className: 'fox-sprite',
    alt: '',
    width: '96',
    height: '96',
    decoding: 'async',
    draggable: 'false',
  });
  foxSpriteImg.addEventListener('error', () => {
    const failed = state.currentPose;
    if (failed && failed !== 'idle') {
      state.failedSprites.add(failed);
      console.error('[Kitsune] Sprite failed to render, falling back to idle:', failed);
      applyPoseSprite('idle');
    }
  });
  const blinkLeft = el('span', { className: 'blink-eye', 'aria-hidden': 'true', hidden: true });
  const blinkRight = el('span', { className: 'blink-eye', 'aria-hidden': 'true', hidden: true });
  const propImg = el('img', {
    className: 'prop-sprite',
    alt: '',
    width: '32',
    height: '32',
    decoding: 'async',
    draggable: 'false',
    hidden: true,
  });
  propImg.addEventListener('error', () => {
    if (state.currentProp) {
      state.failedSprites.add(state.currentProp);
      console.error('[Kitsune] Prop sprite failed to render:', state.currentProp);
      propImg.hidden = true;
    }
  });
  const mascotSlot = el('span', { className: 'mascot-slot' }, [foxSpriteImg, blinkLeft, blinkRight, propImg]);
  const miniLabel = el('span', { className: 'mini-label', textContent: 'Kitsune', hidden: true });
  const moodDot = el('span', { className: 'mood-dot', hidden: true });
  petBtn.append(mascotSlot, miniLabel, moodDot);

  const headNoteOpenBtn = el('button', {
    type: 'button',
    className: 'head-note-open',
    title: 'Click to view scan details',
    textContent: '',
  });
  const headNoteDot = el('span', { className: 'head-note-dot', 'aria-hidden': 'true' });
  const headNoteCloseBtn = el('button', {
    type: 'button',
    className: 'head-note-close',
    title: 'Dismiss notification',
    'aria-label': 'Dismiss notification',
    textContent: '×',
  });
  const headNoteEl = el(
    'div',
    { className: 'head-note', role: 'status', 'aria-live': 'polite', hidden: true },
    [headNoteDot, headNoteOpenBtn, headNoteCloseBtn]
  );

  const bubblePointer = el('div', { className: 'bubble-pointer', 'aria-hidden': 'true' });
  const bubbleContentHost = el('div', { className: 'bubble-inner' });
  const bubble = el(
    'section',
    {
      className: 'bubble',
      role: 'dialog',
      'aria-label': 'Kitsune Guard panel',
      hidden: true,
    },
    [bubblePointer]
  );

  const hoverRing = el('div', { className: 'hover-ring', hidden: true });
  const autoBadge = el('div', { className: 'auto-badge', role: 'status', 'aria-live': 'polite', hidden: true });
  const srLive = el('div', { className: 'sr-live', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });

  wrap.append(petBtn, headNoteEl, bubble);
  shadow.append(hoverRing, autoBadge, srLive, wrap);

  function mountHost() {
    if (!document.getElementById(HOST_ID)) {
      (document.body || document.documentElement).appendChild(host);
    }
  }

  // --- Positioning & Dragging ---
  function getButtonFootprint() {
    if (state.prefs.minimized) return { w: 110, h: 38 };
    const size = getSpriteSize();
    const box = size === 48 ? 56 : size;
    return { w: box, h: box };
  }

  function clampPosition(x, y) {
    const { w, h } = getButtonFootprint();
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.max(8, Math.min(maxX, x)),
      y: Math.max(8, Math.min(maxY, y)),
    };
  }

  function applyPosition() {
    const { w, h } = getButtonFootprint();
    const defX = window.innerWidth - w - 20;
    const defY = window.innerHeight - h - 20;
    const rawX = typeof state.prefs.x === 'number' ? state.prefs.x : defX;
    const rawY = typeof state.prefs.y === 'number' ? state.prefs.y : defY;
    const { x, y } = clampPosition(rawX, rawY);
    wrap.style.left = `${x}px`;
    wrap.style.top = `${y}px`;
    const alignRight = x > window.innerWidth / 2;
    const placeAbove = y >= 46;
    headNoteEl.style.left = alignRight ? 'auto' : '0px';
    headNoteEl.style.right = alignRight ? '0px' : 'auto';
    headNoteEl.style.bottom = placeAbove ? 'calc(100% + 6px)' : 'auto';
    headNoteEl.style.top = placeAbove ? 'auto' : 'calc(100% + 6px)';
    positionBubble(x, y);
  }

  function positionBubble(foxX, foxY) {
    if (bubble.hidden) return;
    const { w, h } = getButtonFootprint();
    const gap = h + 10;
    const openLeft = foxX > window.innerWidth / 2;
    const openAbove = foxY > window.innerHeight / 2;

    bubble.style.left = openLeft ? 'auto' : '0px';
    bubble.style.right = openLeft ? '0px' : 'auto';
    bubble.style.bottom = openAbove ? `${gap}px` : 'auto';
    bubble.style.top = openAbove ? 'auto' : `${gap}px`;

    // Position the square pointer facing the fox box
    const ptrOffset = Math.max(12, Math.round(w / 2) - 5);
    bubblePointer.style.left = openLeft ? 'auto' : `${ptrOffset}px`;
    bubblePointer.style.right = openLeft ? `${ptrOffset}px` : 'auto';
    bubblePointer.style.bottom = openAbove ? '-6px' : 'auto';
    bubblePointer.style.top = openAbove ? 'auto' : '-6px';
  }

  function moveFoxNearRect(rect) {
    if (!rect) return;
    const { w, h } = getButtonFootprint();
    const targetX = Math.max(8, Math.min(window.innerWidth - w - 12, rect.left));
    let targetY = rect.bottom + 8;
    if (targetY + h + 8 > window.innerHeight) {
      targetY = Math.max(8, rect.top - h - 8);
    }
    const { x, y } = clampPosition(Math.round(targetX), Math.round(targetY));
    savePrefs({ x, y, minimized: false, hidden: false });
    applyPrefsToDom();
  }

  function ensureInspectStyle(active) {
    const id = 'ph-kitsune-inspect-style';
    let styleTag = document.getElementById(id);
    if (active) {
      document.documentElement.classList.add('ph-kitsune-inspect');
      if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = id;
        styleTag.textContent = 'html.ph-kitsune-inspect, html.ph-kitsune-inspect * { cursor: crosshair !important; }';
        (document.head || document.documentElement).appendChild(styleTag);
      }
    } else {
      document.documentElement.classList.remove('ph-kitsune-inspect');
      if (styleTag) styleTag.remove();
      hoverRing.hidden = true;
      state.hoveredLink = null;
    }
  }

  function setInspectMode(enabled) {
    state.inspectMode = Boolean(enabled);
    ensureInspectStyle(state.inspectMode);
    if (state.inspectMode) {
      if (state.prefs.hidden || state.prefs.minimized) {
        savePrefs({ hidden: false, minimized: false });
        applyPrefsToDom();
      }
      setFoxState('inspect', { force: true, note: 'Inspect Mode ON' });
      renderInspectHintBubble();
    } else {
      if (state.foxState === 'inspect') {
        restoreUnderlyingState();
      }
      if (state.view === 'inspectHint') {
        closeBubble();
      }
    }
  }

  function blockAnchorElement(anchor, verdictLabel) {
    if (!anchor || anchor.dataset.phBlocked === '1') return;
    anchor.dataset.phBlocked = '1';
    anchor.setAttribute('aria-disabled', 'true');
    anchor.style.textDecoration = 'line-through';
    anchor.style.color = '#B91C1C';
    anchor.style.backgroundColor = '#FEF2F2';
    anchor.style.padding = '1px 4px';
    anchor.style.borderRadius = '4px';
    anchor.title = `Blocked by Kitsune Guard (${verdictLabel || 'RISK'})`;
    const tag = document.createElement('span');
    tag.textContent = ' [BLOCKED]';
    tag.style.fontWeight = '700';
    tag.style.fontSize = '0.82em';
    tag.style.color = '#B91C1C';
    anchor.appendChild(tag);
  }

  function syncPropOverlay() {
    if (state.prefs.minimized || state.prefs.hidden) {
      propImg.hidden = true;
      propImg.alt = '';
      state.currentProp = '';
      return;
    }

    let propName = '';
    if (state.foxState === 'danger') propName = 'bubble_alert';
    else if (state.foxState === 'warning') propName = 'bubble_question';
    else if (state.foxState === 'inspect') propName = 'magnifier';
    else if (state.foxState === 'idle' && state.idleMode === 'sleep') propName = 'zzz';

    if (!propName || state.failedSprites.has(propName)) {
      propImg.hidden = true;
      propImg.alt = '';
      state.currentProp = '';
      return;
    }

    const cfg = PROP_OFFSETS[propName];
    if (!cfg) {
      propImg.hidden = true;
      state.currentProp = '';
      return;
    }

    const scale = getSpriteSize() / 96;
    const propPx = Math.round((cfg.size || 32) * scale);
    state.currentProp = propName;

    propImg.style.width = `${propPx}px`;
    propImg.style.height = `${propPx}px`;
    propImg.style.top = cfg.top !== undefined ? `${Math.round(cfg.top * scale)}px` : 'auto';
    propImg.style.right = cfg.right !== undefined ? `${Math.round(cfg.right * scale)}px` : 'auto';
    propImg.style.bottom = cfg.bottom !== undefined ? `${Math.round(cfg.bottom * scale)}px` : 'auto';
    propImg.style.left = cfg.left !== undefined ? `${Math.round(cfg.left * scale)}px` : 'auto';
    propImg.alt = cfg.alt || '';

    const url = resolveSpriteUrl(propName);
    if (propImg.src !== url) {
      propImg.src = url;
    }
    propImg.hidden = false;
  }

  function updateBlinkDisplay(now = Date.now()) {
    const poseEyes = EYE_POSITIONS[state.currentPose];
    const shouldShow =
      Boolean(state.blinkActive) &&
      !state.prefs.reduceMotion &&
      !state.prefs.minimized &&
      !state.prefs.hidden &&
      !document.hidden &&
      Boolean(poseEyes) &&
      now < state.blinkEndsAt;

    if (!shouldShow) {
      blinkLeft.hidden = true;
      blinkRight.hidden = true;
      return;
    }

    const applyEye = (node, box) => {
      node.style.left = `${((box.x / 96) * 100).toFixed(2)}%`;
      node.style.top = `${((box.y / 96) * 100).toFixed(2)}%`;
      node.style.width = `${((box.w / 96) * 100).toFixed(2)}%`;
      node.style.height = `${((box.h / 96) * 100).toFixed(2)}%`;
      node.hidden = false;
    };
    applyEye(blinkLeft, poseEyes.left);
    applyEye(blinkRight, poseEyes.right);
  }

  function announceState(text) {
    if (!text) return;
    if (state.lastAnnouncement === text) return;
    state.lastAnnouncement = text;
    srLive.textContent = text;
  }

  function randomRange(minMs, maxMs) {
    return minMs + Math.floor(Math.random() * (maxMs - minMs));
  }

  function scheduleNextIdleVariety(now = Date.now()) {
    state.nextIdleVarietyAt = now + randomRange(IDLE_VARIETY_MIN_MS, IDLE_VARIETY_MAX_MS);
  }

  function setIdleMode(mode, now = Date.now()) {
    state.idleMode = mode;
    wrap.dataset.idleMode = mode;
    if (mode === 'sleep') {
      applyPoseSprite('sleep');
      announceState('Kitsune Guard is sleeping after inactivity.');
    } else if (mode === 'stretch') {
      applyPoseSprite('stretch');
      state.idleVarietyUntil = now + IDLE_VARIETY_HOLD_MS;
    } else if (mode === 'yawn') {
      applyPoseSprite('yawn');
      state.idleVarietyUntil = now + IDLE_VARIETY_HOLD_MS;
    } else if (mode === 'wake_yawn') {
      applyPoseSprite('yawn');
      state.idleVarietyUntil = now + WAKE_YAWN_MS;
      announceState('Kitsune Guard woke up.');
    } else {
      applyPoseSprite('idle');
      state.idleVarietyUntil = 0;
    }
    syncPropOverlay();
    updateBlinkDisplay(now);
  }

  function recordInteraction(now = Date.now(), { wake = true } = {}) {
    state.lastInteractionAt = now;
    if (wake && state.foxState === 'idle' && state.idleMode === 'sleep' && !state.demoActive) {
      setIdleMode(state.prefs.reduceMotion ? 'rest' : 'wake_yawn', now);
      if (!state.prefs.reduceMotion) {
        scheduleNextIdleVariety(now);
      }
      return true;
    }
    return false;
  }

  function applyPrefsToDom() {
    const size = getSpriteSize();
    const min = Boolean(state.prefs.minimized);
    host.dataset.theme = state.prefs.theme === 'light' ? 'light' : 'dark';
    wrap.hidden = Boolean(state.prefs.hidden);
    wrap.dataset.reduceMotion = state.prefs.reduceMotion ? 'true' : 'false';
    petBtn.dataset.size = String(size);
    petBtn.classList.toggle('minimized', min);
    miniLabel.hidden = !min;
    if (min) {
      petBtn.style.width = '';
      petBtn.style.height = '';
      mascotSlot.style.width = '24px';
      mascotSlot.style.height = '24px';
      foxSpriteImg.style.width = '24px';
      foxSpriteImg.style.height = '24px';
    } else {
      const box = size === 48 ? 56 : size;
      petBtn.style.width = `${box}px`;
      petBtn.style.height = `${box}px`;
      mascotSlot.style.width = `${size}px`;
      mascotSlot.style.height = `${size}px`;
      foxSpriteImg.style.width = `${size}px`;
      foxSpriteImg.style.height = `${size}px`;
    }
    if (state.prefs.reduceMotion) {
      state.blinkActive = false;
      state.blinkDoublePending = false;
      if (state.foxState === 'scanning') {
        applyPoseSprite('typing1');
      } else if (state.foxState === 'idle' && (state.idleMode === 'stretch' || state.idleMode === 'yawn' || state.idleMode === 'wake_yawn')) {
        setIdleMode('rest');
      }
    }
    syncPropOverlay();
    updateBlinkDisplay();
    if (min && state.view !== 'closed') {
      closeBubble();
    }
    applyPosition();
  }

  // --- Central State Machine (Strict Priorities) ---
  function applyPoseSprite(poseName) {
    state.currentPose = poseName;
    if (!EYE_POSITIONS[poseName]) {
      state.blinkActive = false;
      blinkLeft.hidden = true;
      blinkRight.hidden = true;
    }
    const url = resolveSpriteUrl(poseName);
    if (foxSpriteImg.src !== url) {
      foxSpriteImg.src = url;
    }
  }

  function clearStateTimers() {
    state.scanNextAt = 0;
    state.safeExpiresAt = 0;
    state.clickStep = 0;
    state.clickNextAt = 0;
    state.clickDoneAction = null;
    state.idleVarietyUntil = 0;
    state.blinkActive = false;
    state.blinkEndsAt = 0;
    blinkLeft.hidden = true;
    blinkRight.hidden = true;
  }

  function getUnderlyingState() {
    if (state.stickyOutcome) return state.stickyOutcome;
    if (state.inspectMode) return { state: 'inspect', note: 'Inspect Mode ON' };
    return { state: 'idle', note: 'Ready on this page' };
  }

  function restoreUnderlyingState() {
    const target = getUnderlyingState();
    setFoxState(target.state, { force: true, note: target.note });
  }

  function clearStickyOutcome() {
    state.stickyOutcome = null;
  }

  function startNewScan(note = 'Scanning…') {
    recordInteraction();
    clearStickyOutcome();
    return setFoxState('scanning', { force: true, note });
  }

  function setFoxState(nextState, { force = false, note = '', onClickDone = null, idleMode = 'rest' } = {}) {
    if (!(nextState in STATE_PRIORITY)) nextState = 'idle';

    const curPri = STATE_PRIORITY[state.foxState] || 10;
    const nextPri = STATE_PRIORITY[nextState] || 10;
    if (!force && nextPri < curPri) {
      return false;
    }

    const now = Date.now();
    clearStateTimers();
    state.foxState = nextState;
    wrap.dataset.state = nextState;
    moodDot.hidden = true;
    if (nextState === 'offline') {
      setHeadNotice(note || "I can't reach my brain", 'offline', window.location.href);
    } else {
      syncHeadNotice();
    }

    let srText = '';
    if (nextState === 'dragging') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      applyPoseSprite('hang');
      srText = 'Moving Kitsune Guard.';
    } else if (nextState === 'danger') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      applyPoseSprite('shocked');
      srText = `Danger: ${note || 'high risk link detected'}`;
    } else if (nextState === 'warning') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      applyPoseSprite('worried');
      srText = `Warning: ${note || 'suspicious link detected'}`;
    } else if (nextState === 'offline') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      applyPoseSprite('dizzy');
      note = note || "I can't reach my brain";
      srText = `Offline: ${note}`;
    } else if (nextState === 'inspect') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      applyPoseSprite('alert');
      srText = 'Inspect mode active. Click any link to check it.';
    } else if (nextState === 'scanning') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      state.scanFrameIndex = 0;
      applyPoseSprite('typing1');
      if (!state.prefs.reduceMotion) {
        state.scanNextAt = now + SCAN_FRAME_MS;
      }
      srText = note || 'Scanning link or text.';
    } else if (nextState === 'click') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      state.clickDoneAction = typeof onClickDone === 'function' ? onClickDone : null;
      if (state.prefs.reduceMotion) {
        applyPoseSprite('hop2');
        state.clickStep = 2;
        state.clickNextAt = state.demoActive ? 0 : now + 40;
      } else {
        state.clickStep = 0;
        applyPoseSprite('hop1');
        state.clickNextAt = now + CLICK_HOP_FRAME_MS;
      }
      srText = 'Opening Kitsune Guard menu.';
    } else if (nextState === 'safe') {
      state.idleMode = 'rest';
      wrap.dataset.idleMode = 'rest';
      applyPoseSprite('happy');
      if (!state.demoActive) {
        state.safeExpiresAt = now + SAFE_HOLD_MS;
      }
      srText = `Safe: ${note || 'no phishing indicators detected'}`;
    } else {
      setIdleMode(idleMode, now);
      if (idleMode === 'rest') {
        scheduleNextIdleVariety(now);
        srText = note && note !== 'Ready on this page' ? note : 'Kitsune Guard ready.';
      }
    }

    if (nextState === 'danger' || nextState === 'warning' || nextState === 'offline') {
      if (!state.demoActive) {
        state.stickyOutcome = { state: nextState, note };
      }
    }

    syncPropOverlay();
    if (srText) announceState(srText);

    const sub = bubble.querySelector('.bubble-subtitle');
    if (sub && note) sub.textContent = note;
    return true;
  }

  // --- Single Unified Animation & State Timer Loop ---
  function tickMasterLoop() {
    if (document.hidden || state.prefs.hidden) return;
    const now = Date.now();

    if (state.demoActive && state.demoNextAt > 0 && now >= state.demoNextAt) {
      runStageDemoStep(state.demoStepIndex + 1);
      return;
    }

    if (state.foxState === 'click' && state.clickNextAt > 0 && now >= state.clickNextAt) {
      if (state.clickStep === 0) {
        state.clickStep = 1;
        applyPoseSprite('hop2');
        state.clickNextAt = now + CLICK_HOP_FRAME_MS;
      } else if (state.clickStep === 1) {
        state.clickStep = 2;
        applyPoseSprite('hop3');
        state.clickNextAt = now + CLICK_HOP_FRAME_MS;
      } else {
        const doneCb = state.clickDoneAction;
        state.clickDoneAction = null;
        if (state.demoActive && !state.prefs.reduceMotion) {
          state.clickStep = 0;
          applyPoseSprite('hop1');
          state.clickNextAt = now + CLICK_HOP_FRAME_MS;
        } else {
          state.clickNextAt = 0;
          restoreUnderlyingState();
          if (doneCb) doneCb();
        }
      }
    } else if (state.foxState === 'scanning' && !state.prefs.reduceMotion && state.scanNextAt > 0 && now >= state.scanNextAt) {
      state.scanFrameIndex = (state.scanFrameIndex + 1) % 2;
      applyPoseSprite(state.scanFrameIndex === 0 ? 'typing1' : 'typing2');
      state.scanNextAt = now + SCAN_FRAME_MS;
    } else if (state.foxState === 'safe' && !state.demoActive && state.safeExpiresAt > 0 && now >= state.safeExpiresAt) {
      state.safeExpiresAt = 0;
      restoreUnderlyingState();
    } else if (state.foxState === 'idle' && !state.demoActive && !state.prefs.minimized) {
      if ((state.idleMode === 'stretch' || state.idleMode === 'yawn' || state.idleMode === 'wake_yawn') && state.idleVarietyUntil > 0 && now >= state.idleVarietyUntil) {
        setIdleMode('rest', now);
        scheduleNextIdleVariety(now);
      } else if (state.idleMode === 'rest') {
        if (state.view === 'closed' && now - state.lastInteractionAt >= SLEEP_IDLE_MS) {
          setIdleMode('sleep', now);
        } else if (!state.prefs.reduceMotion && state.view === 'closed' && state.nextIdleVarietyAt > 0 && now >= state.nextIdleVarietyAt) {
          const nextPose = state.lastIdleVarietyPose === 'stretch' ? 'yawn' : 'stretch';
          state.lastIdleVarietyPose = nextPose;
          setIdleMode(nextPose, now);
        }
      }
    }

    // Periodic blink on open-eye poses only
    if (!state.prefs.reduceMotion && !state.prefs.minimized && EYE_POSITIONS[state.currentPose]) {
      if (state.blinkActive && now >= state.blinkEndsAt) {
        state.blinkActive = false;
        if (state.blinkDoublePending) {
          state.blinkDoublePending = false;
          state.nextBlinkAt = now + 140;
        } else {
          state.nextBlinkAt = now + randomRange(BLINK_MIN_MS, BLINK_MAX_MS);
        }
      } else if (!state.blinkActive && now >= state.nextBlinkAt) {
        state.blinkActive = true;
        state.blinkEndsAt = now + BLINK_DURATION_MS;
        if (!state.blinkDoublePending && Math.random() < 0.25) {
          state.blinkDoublePending = true;
        }
      }
      updateBlinkDisplay(now);
    } else {
      state.blinkActive = false;
      blinkLeft.hidden = true;
      blinkRight.hidden = true;
    }
  }

  function ensureMasterLoop() {
    if (document.hidden || state.masterTimer) return;
    state.masterTimer = setInterval(tickMasterLoop, MASTER_TICK_MS);
  }

  function stopMasterLoop() {
    if (state.masterTimer) {
      clearInterval(state.masterTimer);
      state.masterTimer = null;
    }
  }

  // Compatibility adapter for existing callers
  function setMood(mood, note) {
    const map = {
      thinking: 'scanning',
      scanning: 'scanning',
      warn: 'warning',
      warning: 'warning',
      danger: 'danger',
      offline: 'offline',
      safe: 'safe',
      idle: 'idle',
    };
    const mapped = map[mood] || 'idle';
    if (mapped === 'idle') {
      clearStickyOutcome();
      restoreUnderlyingState();
      const sub = bubble.querySelector('.bubble-subtitle');
      if (sub && note) sub.textContent = note;
      return;
    }
    setFoxState(mapped, { note });
  }

  // --- Report Formatting & Exports ---
  function normalizeCheckRecord(target, data, kind = 'url') {
    const score = Math.round(Number(data.risk_percentage ?? data.risk_score ?? 0));
    const lookalike = data.lookalike && data.lookalike.is_lookalike ? data.lookalike : null;
    const isThreat = kind === 'sms'
      ? Boolean(data.is_scam) || score >= 50
      : data.safe === false || score >= 50 || Boolean(lookalike);

    const verdict = String(
      data.verdict || (isThreat ? (score >= 80 ? 'CRITICAL' : 'HIGH') : score >= 30 ? 'SUSPICIOUS' : 'SAFE')
    ).toUpperCase();

    const reasons = [];
    if (data.reason) reasons.push(data.reason);
    if (Array.isArray(data.reasons)) {
      for (const r of data.reasons) {
        if (r && !reasons.includes(r)) reasons.push(r);
      }
    }
    if (!reasons.length) {
      reasons.push(isThreat ? 'Suspicious phishing indicators flagged.' : 'No phishing indicators detected.');
    }

    return {
      kind,
      target,
      verdict,
      score: Math.max(0, Math.min(100, score)),
      isThreat,
      lookalike,
      reasons,
      explain: null,
      detailed: null,
      timestamp: new Date().toISOString(),
    };
  }

  function buildMarkdownReport(rec) {
    const lines = [
      '# Kitsune Guard Security Report',
      '',
      `- **Type:** ${rec.kind.toUpperCase()}`,
      `- **Target:** \`${rec.target}\``,
      `- **Verdict:** **${rec.verdict}** (${rec.score}% Risk)`,
      `- **Checked At:** ${rec.timestamp}`,
      '',
    ];
    if (rec.lookalike) {
      lines.push('## Lookalike Impersonation Warning');
      lines.push(`- **Brand:** ${rec.lookalike.matched_brand}`);
      lines.push(`- **Official Domain:** ${rec.lookalike.official_domain}`);
      lines.push(`- **Method:** ${rec.lookalike.technique}`);
      lines.push('');
    }
    lines.push('## Top Findings');
    rec.reasons.slice(0, 6).forEach((r) => lines.push(`- ${r}`));
    if (rec.explain && rec.explain.toward_phishing && rec.explain.toward_phishing.length) {
      lines.push('');
      lines.push('## Explainable AI Signals');
      rec.explain.toward_phishing.slice(0, 5).forEach((f) => lines.push(`- \`${f.feature}\`: +${f.contribution}`));
    }
    return lines.join('\n');
  }

  async function copyReport(rec, triggerBtn) {
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(rec));
      if (triggerBtn) {
        const old = triggerBtn.textContent;
        triggerBtn.textContent = 'Copied!';
        setTimeout(() => { triggerBtn.textContent = old; }, 1600);
      }
    } catch {
      if (triggerBtn) triggerBtn.textContent = 'Use Download .md';
    }
  }

  function downloadMarkdown(rec) {
    const blob = new Blob([buildMarkdownReport(rec)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kitsune-report-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function formatHeadNoticeText(rec) {
    if (!rec) return '';
    const pct = Math.round(Number(rec.score) || 0);
    if (rec.isThreat || pct >= 80 || String(rec.verdict).toUpperCase() === 'HIGH' || String(rec.verdict).toUpperCase() === 'CRITICAL') {
      return `Scam risk · ${pct}%`;
    }
    if (pct >= 30 || String(rec.verdict).toUpperCase() === 'SUSPICIOUS' || String(rec.verdict).toUpperCase() === 'MEDIUM') {
      return `Be careful · ${pct}%`;
    }
    return `Safe · ${pct}%`;
  }

  function syncHeadNotice() {
    if (!state.headNotice || state.prefs.hidden || state.view !== 'closed') {
      headNoteEl.hidden = true;
      return;
    }
    if (state.headNoticeDismissedUrl && state.headNoticeDismissedUrl === state.headNotice.url && state.headNotice.tone !== 'danger' && state.headNotice.tone !== 'offline') {
      headNoteEl.hidden = true;
      return;
    }
    headNoteEl.dataset.tone = state.headNotice.tone || 'safe';
    headNoteOpenBtn.textContent = state.headNotice.text;
    headNoteCloseBtn.hidden = state.headNotice.tone === 'scanning';
    headNoteEl.hidden = false;
  }

  function setHeadNotice(text, tone = 'safe', url = window.location.href) {
    if (!text) {
      state.headNotice = null;
      syncHeadNotice();
      return;
    }
    if (url !== state.headNoticeDismissedUrl) {
      state.headNoticeDismissedUrl = '';
    }
    state.headNotice = { text, tone, url };
    syncHeadNotice();
  }

  // --- Actions & API Flows ---
  async function runAutoPageScan(targetUrl = window.location.href) {
    const cleanUrl = String(targetUrl || '').trim();
    if (!/^https?:\/\//i.test(cleanUrl)) return null;
    if (state.prefs.hidden || state.prefs.autoPageScan === false) return null;
    if (cleanUrl === state.lastAutoScannedUrl && state.urlCache.has(cleanUrl)) {
      const cached = state.urlCache.get(cleanUrl);
      const tone = cached.isThreat ? (cached.score >= 80 ? 'danger' : 'warning') : cached.score >= 30 ? 'warning' : 'safe';
      setHeadNotice(formatHeadNoticeText(cached), tone, cleanUrl);
      return cached;
    }
    state.lastAutoScannedUrl = cleanUrl;
    if (state.view === 'closed') {
      setFoxState('scanning', { force: true, note: 'Scanning site…' });
    }
    setHeadNotice('Scanning site…', 'scanning', cleanUrl);

    const resp = await sendBgMessage({ action: 'kitsuneCheckUrl', url: cleanUrl });
    if (window.location.href !== cleanUrl && state.lastAutoScannedUrl !== cleanUrl) {
      return null;
    }
    if (!resp.ok) {
      const offlineMsg = resp.error && /reloaded|refresh/i.test(resp.error)
        ? 'Refresh page to scan'
        : "I can't reach my brain";
      setHeadNotice(offlineMsg, 'offline', cleanUrl);
      if (state.view === 'closed') {
        setFoxState('offline', { force: true, note: offlineMsg });
      }
      return null;
    }

    const rec = normalizeCheckRecord(cleanUrl, resp.data, 'url');
    state.urlCache.set(cleanUrl, rec);
    state.lastRecord = rec;
    const tone = rec.isThreat ? (rec.score >= 80 ? 'danger' : 'warning') : rec.score >= 30 ? 'warning' : 'safe';
    setHeadNotice(formatHeadNoticeText(rec), tone, cleanUrl);
    if (state.view === 'closed') {
      setFoxState(tone, { force: true, note: `${rec.verdict} · ${rec.score}% risk` });
    }
    return rec;
  }

  async function runUrlCheck(rawUrl, options = {}) {
    const trimmed = String(rawUrl || '').trim();
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (options.linkRect) {
      moveFoxNearRect(options.linkRect);
    }
    startNewScan('Scanning URL…');
    renderThinking(`Checking ${url}`);
    const resp = await sendBgMessage({ action: 'kitsuneCheckUrl', url });
    if (!resp.ok) {
      renderError(resp.error);
      return null;
    }
    const rec = normalizeCheckRecord(url, resp.data, 'url');
    state.urlCache.set(url, rec);
    rec.linkEl = options.linkEl || null;
    rec.fromInspect = Boolean(options.fromInspect);
    rec.demoLabel = options.demoLabel || null;
    state.lastRecord = rec;
    const outcome = rec.isThreat ? (rec.score >= 80 ? 'danger' : 'warning') : rec.score >= 30 ? 'warning' : 'safe';
    setHeadNotice(formatHeadNoticeText(rec), outcome, window.location.href);
    setFoxState(outcome, { force: true, note: `${rec.verdict} · ${rec.score}% risk` });
    renderVerdictBubble(rec);
    return rec;
  }

  async function runSmsOrTextCheck(text, options = {}) {
    startNewScan('Scanning selected text…');
    renderThinking('Analyzing text for scam & smishing cues…');
    const resp = await sendBgMessage({ action: 'kitsuneAnalyzeSms', text });
    if (!resp.ok) {
      renderError(resp.error);
      return null;
    }
    const rec = normalizeCheckRecord(text.length > 90 ? `${text.slice(0, 90)}…` : text, resp.data, 'sms');
    rec.demoLabel = options.demoLabel || null;
    state.lastRecord = rec;
    const outcome = rec.isThreat ? (rec.score >= 80 ? 'danger' : 'warning') : 'safe';
    setFoxState(outcome, { force: true, note: `${rec.verdict} · ${rec.score}% risk` });
    renderVerdictBubble(rec);
    return rec;
  }

  function detectPageScanContext() {
    const hostLower = (window.location.hostname || '').toLowerCase();
    if (/(^|\.)mail\.google\.com$/.test(hostLower)) {
      return { screenshot: true, mode: 'email', platform: 'Gmail' };
    }
    if (/(^|\.)(outlook\.live\.com|outlook\.office\.com|mail\.yahoo\.com|mail\.proton\.me)$/.test(hostLower)) {
      return { screenshot: true, mode: 'email', platform: 'Webmail' };
    }
    if (/(^|\.)web\.whatsapp\.com$/.test(hostLower)) {
      return { screenshot: true, mode: 'whatsapp', platform: 'WhatsApp' };
    }
    if (/(^|\.)(messages\.google\.com|voice\.google\.com|web\.telegram\.org|discord\.com)$/.test(hostLower)) {
      return { screenshot: true, mode: 'sms', platform: 'Messages' };
    }
    return { screenshot: false, mode: 'url', platform: 'Website' };
  }

  function extractVisibleMainTextFallback() {
    try {
      const mainEl = document.querySelector('[role="main"], #main, .nH, main') || document.body;
      const raw = (mainEl && mainEl.innerText) ? mainEl.innerText : '';
      return raw.replace(/\s+/g, ' ').trim().slice(0, 2500);
    } catch {
      return '';
    }
  }

  async function runScreenshotScan(ctx) {
    startNewScan(`Capturing ${ctx.platform}…`);
    setFoxState('scanning', { force: true, note: `Scanning ${ctx.platform}…` });

    // Hide Kitsune briefly so it does not cover the email/chat screenshot
    const prevVisibility = host.style.visibility;
    host.style.visibility = 'hidden';
    await new Promise((r) => setTimeout(r, 75));
    let resp;
    try {
      const textHint = extractVisibleMainTextFallback();
      resp = await sendBgMessage({
        action: 'kitsuneAnalyzeScreenshot',
        mode: ctx.mode,
        platform: ctx.platform,
        url: window.location.href,
        textHint,
      });
    } finally {
      host.style.visibility = prevVisibility || 'visible';
    }

    renderThinking(`Analyzing ${ctx.platform} screenshot…`);
    if (!resp || !resp.ok) {
      renderError((resp && resp.error) || `Could not scan ${ctx.platform} screenshot.`);
      return null;
    }

    const d = resp.data || {};
    const score = Number.isFinite(Number(d.risk_score)) ? Math.round(Number(d.risk_score)) : 0;
    const isThreat = Boolean(d.is_threat) || score >= 50;
    const verdict = String(d.verdict || (score >= 80 ? 'CRITICAL' : isThreat ? 'HIGH' : score >= 30 ? 'SUSPICIOUS' : 'SAFE')).toUpperCase();

    const rec = {
      kind: 'screenshot',
      mode: d.mode || ctx.mode,
      platform: d.platform || ctx.platform,
      target: `${d.platform || ctx.platform} screen`,
      verdict,
      score,
      isThreat,
      lookalike: null,
      reasons: Array.isArray(d.reasons) && d.reasons.length ? d.reasons : ['No scam indicators detected on this screen.'],
      detailedReasons: Array.isArray(d.detailed_reasons) ? d.detailed_reasons : [],
      extractedUrls: Array.isArray(d.extracted_urls) ? d.extracted_urls : [],
      ocrText: String(d.ocr_text || ''),
      sender: String(d.sender || ''),
      sourceUsed: String(d.source || 'screenshot_ocr'),
      recommendations: Array.isArray(d.recommendations) ? d.recommendations : [],
      explain: null,
      detailed: null,
      timestamp: new Date().toISOString(),
    };

    state.lastRecord = rec;
    const outcome = rec.isThreat ? (rec.score >= 80 ? 'danger' : 'warning') : rec.score >= 30 ? 'warning' : 'safe';
    setHeadNotice(formatHeadNoticeText(rec), outcome, window.location.href);
    setFoxState(outcome, { force: true, note: `${rec.platform}: ${rec.verdict} · ${rec.score}%` });
    renderVerdictBubble(rec);
    return rec;
  }

  async function runSmartHotkeyScan() {
    const ctx = detectPageScanContext();
    if (ctx.screenshot) {
      return runScreenshotScan(ctx);
    }
    return runUrlCheck(window.location.href);
  }

  async function runDetailsOrExplain(rec, focusExplain = false, openDeep = false) {
    if (!rec) {
      await runUrlCheck(window.location.href);
      rec = state.lastRecord;
      if (!rec) return;
    }
    if (rec.kind !== 'url') {
      if (openDeep) renderDeepReasonBubble(rec);
      else renderDetailsBubble(rec);
      return;
    }
    if (!openDeep || (!rec.detailed || !rec.explain)) {
      startNewScan(focusExplain ? 'Computing XAI weights…' : 'Running detailed scan…');
      renderThinking(openDeep ? 'Gathering detailed breakdown…' : (focusExplain ? 'Explaining risk features…' : 'Scanning…'));
      const resp = await sendBgMessage({
        action: focusExplain && !openDeep ? 'kitsuneExplainUrl' : 'kitsuneAnalyzeDetailed',
        url: rec.target,
      });
      if (!resp.ok) {
        renderError(resp.error);
        return;
      }
      if (focusExplain && !openDeep) {
        rec.explain = resp.data;
      } else {
        rec.detailed = resp.data.detailed;
        rec.explain = resp.data.explain;
      }
    }
    const outcome = rec.isThreat ? (rec.score >= 80 ? 'danger' : 'warning') : 'safe';
    setFoxState(outcome, { force: true, note: `${rec.verdict} · ${rec.score}% risk` });
    if (openDeep) renderDeepReasonBubble(rec);
    else renderDetailsBubble(rec);
  }

  // --- Bubble View Rendering ---
  function openBubble(viewName) {
    if (state.prefs.minimized) {
      savePrefs({ minimized: false });
      applyPrefsToDom();
    }
    state.view = viewName;
    bubble.classList.toggle('deep-mode', viewName === 'deep');
    bubble.hidden = false;
    headNoteEl.hidden = true;
    petBtn.setAttribute('aria-expanded', 'true');
    applyPosition();
  }

  const STAGE_DEMO_STEPS = [
    { foxState: 'idle', idleMode: 'rest', label: 'Idle (bob)', note: 'Idle — slow 2px bob' },
    { foxState: 'idle', idleMode: 'stretch', label: 'Idle variety (stretch)', note: 'Idle stretch' },
    { foxState: 'idle', idleMode: 'yawn', label: 'Idle variety (yawn)', note: 'Idle yawn' },
    { foxState: 'idle', idleMode: 'sleep', label: 'Sleep (sleep + Zzz)', note: 'Sleeping after 2m inactivity' },
    { foxState: 'click', label: 'Click (hop1 -> hop2 -> hop3)', note: 'Click hop animation' },
    { foxState: 'scanning', label: 'Scanning (typing1 / typing2)', note: 'Scanning…' },
    { foxState: 'safe', label: 'Safe (happy)', note: 'SAFE · Verified low risk' },
    { foxState: 'warning', label: 'Warning (worried + ?)', note: 'SUSPICIOUS · Caution advised' },
    { foxState: 'danger', label: 'Danger (shocked + !)', note: 'HIGH RISK · Danger alert' },
    { foxState: 'inspect', label: 'Inspect (alert + magnifier)', note: 'Inspect Mode ON' },
    { foxState: 'offline', label: "Offline (dizzy)", note: "I can't reach my brain" },
    { foxState: 'dragging', label: 'Dragging (hang)', note: 'Moving Kitsune Guard' },
  ];

  function stopStageDemo() {
    state.demoActive = false;
    state.demoStepIndex = 0;
    state.demoNextAt = 0;
  }

  function setBubbleContent(...nodes) {
    bubble.replaceChildren(bubblePointer, ...nodes);
  }

  const OVERLAY_LEX_MAP = {
    host_entropy: 'Random-looking site name',
    url_entropy: 'Random-looking web link',
    url_length: 'Long web link',
    host_length: 'Long site name',
    path_length: 'Long page path',
    num_dots: 'Extra dots in link',
    n_dots: 'Extra dots in link',
    num_hyphens: 'Dashes in web link',
    n_hyphens: 'Dashes in web link',
    num_digits: 'Numbers in site name',
    n_digits: 'Numbers in site name',
    n_digits_ratio: 'Many numbers in link',
    has_port: 'Unusual port number',
    is_ip: 'Uses raw numbers instead of name',
    has_ip: 'Uses raw numbers instead of name',
    has_https: 'Has HTTPS lock',
    is_https: 'Has HTTPS lock',
    suspicious_tld: 'Unusual web ending',
    subdomain_count: 'Extra sections in address',
    n_subdomains: 'Extra sections in address',
  };

  function isNoiseFeature(raw) {
    return String(raw || '').startsWith('char:');
  }

  function humanizeOverlayFeature(raw) {
    const s = String(raw || '').trim();
    const colon = s.indexOf(':');
    if (colon === -1) return s.replace(/_/g, ' ');
    const kind = s.slice(0, colon);
    const name = s.slice(colon + 1);
    if (kind === 'lex') return OVERLAY_LEX_MAP[name] || name.replace(/^n_/, 'Number of ').replace(/_/g, ' ');
    if (kind === 'word') return `Contains "${name}"`;
    if (kind === 'char') return `Pattern "${name}"`;
    return `${kind}: ${name}`;
  }

  function humanizeOverlayLayer(name) {
    const map = {
      'Basic Validation': 'Web Address Format',
      'Feature Analysis': 'Words & Length',
      'Content Analysis': 'Page Text & Links',
      'ML Classification': 'AI Scam Detector',
      'Live Website Verification': 'Live Website Check',
      'Live Analysis': 'Live Website Check',
      'Lookalike Detection': 'Fake Brand Check',
    };
    return map[name] || name || 'Safety Check';
  }

  function humanizeOverlayVerdict(verdict, isThreat, score) {
    const v = String(verdict || '').toUpperCase();
    if (v === 'CRITICAL' || score >= 80) return 'DANGEROUS';
    if (v === 'HIGH' || isThreat) return 'HIGH RISK';
    if (v === 'SUSPICIOUS' || v === 'MEDIUM' || score >= 35) return 'BE CAREFUL';
    if (v === 'SAFE' || v === 'LOW') return 'LOOKS SAFE';
    return v || 'CHECKED';
  }

  function formatOverlayRiskBar(score, verdict, isThreat = false) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
    const filled = Math.round((clamped / 100) * 10);
    const bar = '\u2588'.repeat(filled) + '-'.repeat(10 - filled);
    return `SCORE [${bar}] ${clamped}% · ${humanizeOverlayVerdict(verdict, isThreat, clamped)}`;
  }

  function classifyOverlaySignal(text, rec) {
    const s = String(text || '').toLowerCase();
    const isRisk = /(phish|spoof|impersonat|suspicious|urgent|blocked|suspend|kyc|risk|critical|high|fake|homoglyph|mismatch|typosquat|malicious|ip address|untrusted|expired|no https)/.test(s);
    const isSafe = /(official|verified|legitimate|clean|low risk|no phishing|passed|safe|valid https)/.test(s);
    if (isRisk || (rec?.isThreat && !isSafe)) return { cls: 'sig-risk', prefix: '[!] RISK:' };
    if (isSafe || (!rec?.isThreat && (rec?.score || 0) < 30)) return { cls: 'sig-safe', prefix: '[\u2713] PASS:' };
    return { cls: 'sig-info', prefix: '[i] NOTE:' };
  }

  function renderDemoBubble(step, index) {
    openBubble('demo');
    const nextBtn = makeSmallBtn(
      index + 1 < STAGE_DEMO_STEPS.length ? '[ Next -> ]' : '[ Finish ]',
      'primary',
      () => runStageDemoStep(index + 1)
    );
    const stopBtn = makeSmallBtn('[ Stop ]', '', () => {
      stopStageDemo();
      restoreUnderlyingState();
      renderMenuBubble();
    });

    setBubbleContent(
      buildBubbleHeader(`Test mode · ${index + 1}/${STAGE_DEMO_STEPS.length}`),
      el('div', { className: 'bubble-body' }, [
        el('div', { className: 'verdict-row' }, [
          el('span', { className: 'badge safe', textContent: `STEP ${index + 1} / ${STAGE_DEMO_STEPS.length}` }),
          el('span', { className: 'score-pill', textContent: '2s each' }),
        ]),
        el('div', { className: 'target-line', textContent: `${step.label} — ${step.note}` }),
        el('div', { className: 'action-row' }, [nextBtn, stopBtn]),
      ])
    );
  }

  function runStageDemoStep(index) {
    if (!state.demoActive) return;
    if (index >= STAGE_DEMO_STEPS.length) {
      stopStageDemo();
      restoreUnderlyingState();
      renderMenuBubble();
      return;
    }
    state.demoStepIndex = index;
    const step = STAGE_DEMO_STEPS[index];
    renderDemoBubble(step, index);
    setFoxState(step.foxState, {
      force: true,
      note: step.note,
      idleMode: step.idleMode || 'rest',
    });
    state.demoNextAt = Date.now() + TEST_MODE_STEP_MS;
  }

  function startStageDemo() {
    clearStickyOutcome();
    state.demoActive = true;
    runStageDemoStep(0);
  }

  async function executeCommandInput(rawCmd, mode = 'bubble') {
    const cmd = String(rawCmd || '').trim();
    if (!cmd) return;
    const lower = cmd.toLowerCase();

    if (mode === 'chat') {
      state.chatLog.push({ role: 'user', text: cmd });
      renderChatBubble();
    }

    const replyChat = (text, mood, note, details = []) => {
      if (mood) setMood(mood, note);
      if (mode === 'chat') {
        state.chatLog.push({ role: 'bot', text, details });
        renderChatBubble();
      }
    };

    if (/^(get |show )?(the )?(report|summary)/i.test(lower)) {
      if (!state.lastRecord) {
        if (mode === 'chat') {
          replyChat('No report yet. Try "test https://sbi-kyc-demo.invalid" or click "Check this page".', 'idle', 'Ready');
        } else {
          await runUrlCheck(window.location.href);
        }
        return;
      }
      const r = state.lastRecord;
      if (mode === 'chat') {
        replyChat(`${r.verdict} (${r.score}% risk) for ${r.target}. Reasons: ${r.reasons.slice(0, 3).join('; ')}`, r.isThreat ? 'danger' : 'safe', `${r.verdict} · ${r.score}%`);
      } else {
        const mood = r.isThreat ? (r.score >= 80 ? 'danger' : 'warning') : 'safe';
        setMood(mood, `${r.verdict} · ${r.score}% risk`);
        renderVerdictBubble(r);
      }
      return;
    }

    if (/^(explain|why)/i.test(lower)) {
      if (mode === 'bubble') {
        await runDetailsOrExplain(state.lastRecord, true);
        return;
      }
      setMood('thinking', 'Explaining risk…');
      const targetUrl = (state.lastRecord && state.lastRecord.kind === 'url' && state.lastRecord.target) || window.location.href;
      const resp = await sendBgMessage({ action: 'kitsuneExplainUrl', url: targetUrl });
      if (!resp.ok) {
        replyChat(resp.error, 'offline', "I can't reach my brain");
      } else {
        const topRisk = (resp.data.toward_phishing || []).slice(0, 3).map((f) => `+${f.contribution} ${f.feature}`);
        replyChat(`ML phishing probability ${Math.round((resp.data.phishing_probability || 0) * 100)}%. Top drivers: ${topRisk.join(', ') || 'none'}.`, 'idle', 'Explanation ready');
      }
      return;
    }

    if (/^(health|status)/i.test(lower)) {
      setMood('thinking', 'Checking brain status…');
      const resp = await sendBgMessage({ action: 'kitsuneHealth' });
      if (!resp.ok) {
        if (mode === 'chat') replyChat(resp.error, 'offline', "I can't reach my brain");
        else renderError(resp.error);
      } else {
        const msg = `Server ${resp.data.status} (${resp.data.layers_count} detection layers loaded).`;
        if (mode === 'chat') replyChat(msg, 'safe', 'Brain online');
        else renderError(msg, 'safe');
      }
      return;
    }

    if (/^lookalike\s+/i.test(lower)) {
      const domain = cmd.replace(/^lookalike\s+/i, '').trim();
      setMood('thinking', 'Checking lookalike…');
      if (mode === 'bubble') renderThinking(`Checking lookalike patterns for ${domain}`);
      const resp = await sendBgMessage({ action: 'kitsuneLookalikeCheck', domain });
      if (!resp.ok) {
        if (mode === 'chat') replyChat(resp.error, 'offline', "I can't reach my brain");
        else renderError(resp.error);
        return;
      }
      const d = resp.data;
      const isLook = Boolean(d.is_lookalike);
      const rec = {
        kind: 'lookalike',
        target: d.host || d.matched_brand || domain,
        verdict: isLook ? 'HIGH' : d.is_official ? 'SAFE' : 'UNKNOWN',
        score: isLook ? 92 : d.is_official ? 5 : 20,
        isThreat: isLook,
        lookalike: isLook ? d : null,
        reasons: [
          isLook ? d.reason : d.is_official ? `Verified official ${d.matched_brand} domain.` : `No Indian bank impersonation matched for ${domain}.`,
        ],
        explain: null,
        detailed: null,
        timestamp: new Date().toISOString(),
      };
      state.lastRecord = rec;
      if (mode === 'chat') {
        replyChat(`${rec.verdict} (${rec.score}%): ${rec.reasons[0]}`, isLook ? 'danger' : 'safe', `${rec.verdict} · ${rec.score}%`);
      } else {
        setMood(isLook ? 'danger' : 'safe', `${rec.verdict} · ${rec.score}%`);
        renderVerdictBubble(rec);
      }
      return;
    }

    if (/^(check\s+)?sms[:\s]+/i.test(lower)) {
      const text = cmd.replace(/^(check\s+)?sms[:\s]+/i, '').trim();
      if (mode === 'bubble') {
        await runSmsOrTextCheck(text);
        return;
      }
      setMood('thinking', 'Scanning SMS…');
      const resp = await sendBgMessage({ action: 'kitsuneAnalyzeSms', text });
      if (!resp.ok) {
        replyChat(resp.error, 'offline', "I can't reach my brain");
      } else {
        const rec = normalizeCheckRecord(text, resp.data, 'sms');
        state.lastRecord = rec;
        replyChat(`SMS Verdict: ${rec.verdict} (${rec.score}% risk). ${rec.reasons.slice(0, 2).join('; ')}`, rec.isThreat ? 'danger' : 'safe', `${rec.verdict} · ${rec.score}%`);
      }
      return;
    }

    const urlMatch = cmd.match(/https?:\/\/[^\s]+/i);
    const candidate = urlMatch ? urlMatch[0] : cmd.replace(/^(test|check|scan)\s+/i, '').trim();
    if (mode === 'bubble') {
      await runUrlCheck(candidate);
      return;
    }
    const targetUrl = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
    setMood('thinking', 'Scanning URL…');
    const resp = await sendBgMessage({ action: 'kitsuneCheckUrl', url: targetUrl });
    if (!resp.ok) {
      replyChat(resp.error, 'offline', "I can't reach my brain");
    } else {
      const rec = normalizeCheckRecord(targetUrl, resp.data, 'url');
      state.urlCache.set(targetUrl, rec);
      state.lastRecord = rec;
      replyChat(`${rec.verdict} (${rec.score}% risk) for ${rec.target}. ${rec.reasons[0] || ''}`, rec.isThreat ? 'danger' : 'safe', `${rec.verdict} · ${rec.score}%`);
    }
  }

  function closeBubble() {
    stopStageDemo();
    clearStickyOutcome();
    state.view = 'closed';
    bubble.hidden = true;
    petBtn.setAttribute('aria-expanded', 'false');
    restoreUnderlyingState();
    syncHeadNotice();
  }

  function buildBubbleHeader(subtitleText) {
    const minBtn = el('button', {
      type: 'button',
      className: 'icon-btn',
      title: 'Shrink Kitsune to a tiny pill',
      'aria-label': 'Minimize Kitsune',
      textContent: '-',
    });
    minBtn.addEventListener('click', () => {
      savePrefs({ minimized: true });
      applyPrefsToDom();
    });

    const hideBtn = el('button', {
      type: 'button',
      className: 'icon-btn',
      title: 'Hide Kitsune (turn back on from the toolbar icon)',
      'aria-label': 'Hide Kitsune',
      textContent: 'Hide',
    });
    hideBtn.addEventListener('click', () => {
      closeBubble();
      savePrefs({ hidden: true });
      applyPrefsToDom();
    });

    const closeBtn = el('button', {
      type: 'button',
      className: 'icon-btn',
      title: 'Close popup (Esc)',
      'aria-label': 'Close popup',
      textContent: '×',
    });
    closeBtn.addEventListener('click', closeBubble);

    return el('div', { className: 'bubble-header' }, [
      el('div', { className: 'bubble-title-wrap' }, [
        el('span', { className: 'bubble-title', textContent: 'Kitsune Guard' }),
        el('span', { className: 'bubble-subtitle', textContent: subtitleText || 'Ready on this page' }),
      ]),
      el('div', { className: 'header-btns' }, [minBtn, hideBtn, closeBtn]),
    ]);
  }

  function renderInspectHintBubble() {
    openBubble('inspectHint');
    const keep = Boolean(state.prefs.inspectKeepChecking);
    const modeToggleBtn = makeSmallBtn(
      keep ? '[ Check many links ]' : '[ Check 1 link ]',
      '',
      () => {
        savePrefs({ inspectKeepChecking: !state.prefs.inspectKeepChecking });
        renderInspectHintBubble();
      }
    );
    const exitBtn = makeSmallBtn('[ Done (Esc) ]', 'primary', () => setInspectMode(false));
    const menuBtn = makeSmallBtn('[ Menu ]', '', () => {
      setInspectMode(false);
      renderMenuBubble();
    });

    setBubbleContent(
      buildBubbleHeader('Link Checker (Shift+0)'),
      el('div', { className: 'bubble-body' }, [
        el('div', {
          className: 'hint-box',
          textContent: "Click any link on the page and I'll check if it's safe before it opens.",
        }),
        el('div', { className: 'action-row' }, [modeToggleBtn, exitBtn, menuBtn]),
      ])
    );
  }

  function renderMenuBubble() {
    openBubble('menu');
    const autoBtn = makeMenuBtn(
      `Hover: ${state.prefs.autoMode ? 'ON' : 'OFF'}`,
      state.prefs.autoMode ? 'accent' : '',
      () => {
        const next = !state.prefs.autoMode;
        savePrefs({ autoMode: next });
        if (!next) {
          clearTimeout(state.autoTimer);
          autoBadge.hidden = true;
        } else {
          state.autoPausedReason = null;
        }
        renderMenuBubble();
      }
    );
    autoBtn.setAttribute('aria-pressed', state.prefs.autoMode ? 'true' : 'false');

    const themeToggleBtn = makeSmallBtn(
      state.prefs.theme === 'light' ? 'Theme: Light' : 'Theme: Dark',
      '',
      () => {
        const next = state.prefs.theme === 'light' ? 'dark' : 'light';
        savePrefs({ theme: next });
        applyPrefsToDom();
        renderMenuBubble();
      }
    );
    const reduceBtn = makeSmallBtn(
      `Calm: ${state.prefs.reduceMotion ? 'ON' : 'OFF'}`,
      state.prefs.reduceMotion ? 'primary' : '',
      () => {
        savePrefs({ reduceMotion: !state.prefs.reduceMotion });
        applyPrefsToDom();
        renderMenuBubble();
      }
    );
    reduceBtn.setAttribute('aria-pressed', state.prefs.reduceMotion ? 'true' : 'false');

    const bottomRow = el('div', { className: 'action-row', style: { marginTop: '6px', alignItems: 'center' } }, [
      themeToggleBtn,
      reduceBtn,
      ...(state.stickyOutcome
        ? [
          makeSmallBtn('Clear alert', '', () => {
            clearStickyOutcome();
            restoreUnderlyingState();
            renderMenuBubble();
          }),
        ]
        : []),
    ]);

    setBubbleContent(
      buildBubbleHeader('Quick menu'),
      el('div', { className: 'bubble-body' }, [
        el('div', { className: 'menu-grid' }, [
          makeMenuBtn('Check site', 'accent', () => runUrlCheck(window.location.href)),
          makeMenuBtn('Scan screen', '', () => runSmartHotkeyScan()),
          makeMenuBtn('Pick link', '', () => setInspectMode(true)),
          makeMenuBtn('Check link', '', () => renderLinkPromptBubble()),
          makeMenuBtn('Check text', '', () => {
            const sel = (window.getSelection && window.getSelection().toString().trim()) || '';
            if (!sel) {
              renderError('Highlight some text or a link first.', 'idle');
              return;
            }
            if (/^https?:\/\/\S+$/i.test(sel)) runUrlCheck(sel);
            else runSmsOrTextCheck(sel);
          }),
          makeMenuBtn('Last result', '', () => executeCommandInput('get report', 'bubble')),
          makeMenuBtn('Why score?', '', () => executeCommandInput('explain', 'bubble')),
          autoBtn,
          makeMenuBtn('Ask Kitsune', '', () => renderChatBubble()),
        ]),
        bottomRow,
      ])
    );
  }

  function makeMenuBtn(label, extraClass, onClick) {
    const btn = el('button', {
      type: 'button',
      className: `menu-btn ${extraClass}`.trim(),
      textContent: label,
    });
    btn.addEventListener('click', onClick);
    return btn;
  }

  function renderThinking(message) {
    openBubble('thinking');
    setBubbleContent(
      buildBubbleHeader('Scanning…'),
      el('div', { className: 'bubble-body' }, [
        el('div', { className: 'transcript-line' }, [
          el('span', { className: 't-bullet', textContent: '*' }),
          el('span', { textContent: 'Scanning…', style: { color: 'var(--accent)', fontWeight: '700' } }),
        ]),
        el('div', { className: 'target-line', textContent: message }),
        el('div', { className: 'action-row' }, [
          makeSmallBtn('Back', '', renderMenuBubble),
        ]),
      ])
    );
  }

  function renderError(message, moodOverride = 'offline') {
    openBubble('error');
    setMood(moodOverride, moodOverride === 'offline' ? "I can't reach my brain" : 'Notice');
    setBubbleContent(
      buildBubbleHeader(moodOverride === 'offline' ? 'Connection issue' : 'Notice'),
      el('div', { className: 'bubble-body' }, [
        el('div', { className: 'verdict-row' }, [
          el('span', { className: 'badge offline', textContent: moodOverride === 'offline' ? 'OFFLINE / AUTH' : 'INFO' }),
        ]),
        el('div', { className: 'target-line', textContent: message }),
        el('div', { className: 'action-row' }, [
          makeSmallBtn('[ Menu ]', 'primary', renderMenuBubble),
          makeSmallBtn('[ Open chat ]', '', renderChatBubble),
        ]),
      ])
    );
  }

  function renderLinkPromptBubble() {
    openBubble('linkPrompt');
    const input = el('input', {
      type: 'text',
      className: 'text-input',
      placeholder: '> URL or command: test https://..., sms ..., get report',
      'aria-label': 'URL or Kitsune command',
    });
    const form = el('form', { className: 'prompt-form' }, [
      input,
      el('div', { className: 'action-row' }, [
        el('button', { type: 'submit', className: 'small-btn primary', textContent: '[ Run ]' }),
        makeSmallBtn('[ get report ]', '', () => executeCommandInput('get report', 'bubble')),
        makeSmallBtn('[ explain ]', '', () => executeCommandInput('explain', 'bubble')),
        makeSmallBtn('[ Back ]', '', renderMenuBubble),
      ]),
    ]);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value.trim()) executeCommandInput(input.value.trim(), 'bubble');
    });

    setBubbleContent(
      buildBubbleHeader('Check link or command'),
      el('div', { className: 'bubble-body' }, [form])
    );
    setTimeout(() => input.focus(), 20);
  }

  // Rule 12: Boxed numbered permission-style confirmation prompt
  function renderConfirmOpenPrompt(rec) {
    openBubble('confirm');
    let selected = 0; // Default safe choice (index 0)
    const options = [
      { label: '1. No, keep it blocked', action: () => renderVerdictBubble(rec) },
      { label: '2. Open once', action: () => { window.open(rec.target, '_blank', 'noopener,noreferrer'); renderVerdictBubble(rec); } },
      {
        label: '3. Copy link instead',
        action: () => {
          try { navigator.clipboard.writeText(rec.target); } catch { }
          renderVerdictBubble(rec);
        },
      },
    ];

    const listEl = el('div', { className: 'confirm-list', role: 'listbox', 'aria-label': 'Confirm navigation options' });
    const btns = options.map((opt, idx) => {
      const b = el('button', { type: 'button', className: 'confirm-opt' });
      b.addEventListener('click', () => {
        cleanup();
        opt.action();
      });
      listEl.appendChild(b);
      return b;
    });

    const syncHighlight = () => {
      btns.forEach((b, idx) => {
        const isSel = idx === selected;
        b.classList.toggle('selected', isSel);
        b.textContent = `${isSel ? '\u276F' : ' '} ${options[idx].label}`;
        b.setAttribute('aria-selected', isSel ? 'true' : 'false');
      });
    };
    syncHighlight();

    const onKey = (e) => {
      if (state.view !== 'confirm') {
        cleanup();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selected = (selected + 1) % options.length;
        syncHighlight();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selected = (selected + options.length - 1) % options.length;
        syncHighlight();
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        e.preventDefault();
        const i = Number(e.key) - 1;
        cleanup();
        options[i].action();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        cleanup();
        options[selected].action();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup();
        renderVerdictBubble(rec);
      }
    };
    function cleanup() {
      window.removeEventListener('keydown', onKey, true);
    }
    window.addEventListener('keydown', onKey, true);

    setBubbleContent(
      buildBubbleHeader('Permission prompt'),
      el('div', { className: 'bubble-body' }, [
        el('div', { className: 'confirm-box' }, [
          el('div', { className: 'confirm-q', textContent: `Open this ${rec.verdict} (${rec.score}%) link?` }),
          el('div', { className: 'target-line', textContent: rec.target }),
          listEl,
          el('div', { className: 'footer-note', style: { marginTop: '4px', paddingTop: '4px' } }, [
            el('span', { textContent: 'Arrows / 1-3 / Enter select · Esc cancel' }),
          ]),
        ]),
      ])
    );
    btns[0].focus();
  }

  function renderVerdictBubble(rec) {
    openBubble('verdict');
    const tierClass = rec.isThreat ? (rec.score >= 80 ? 'danger' : 'warning') : rec.score >= 30 ? 'warning' : 'safe';
    const friendlyVerdict = humanizeOverlayVerdict(rec.verdict, rec.isThreat, rec.score);

    const detailsBtn = makeSmallBtn('Why?', 'primary', () => runDetailsOrExplain(rec, false));
    const deepBtn = makeSmallBtn('Detailed Reason', '', () => runDetailsOrExplain(rec, false, true));
    const menuBtn = makeSmallBtn('Menu', '', renderMenuBubble);

    const actions = [];
    if (rec.kind === 'url' && (rec.fromInspect || rec.linkEl)) {
      const openBtn = makeSmallBtn('Open', '', () => {
        const isSafeOrLow = !rec.isThreat && rec.score < 40;
        if (!isSafeOrLow) {
          renderConfirmOpenPrompt(rec);
          return;
        }
        window.open(rec.target, '_blank', 'noopener,noreferrer');
      });
      const blockBtn = makeSmallBtn(
        rec.linkEl && rec.linkEl.dataset.phBlocked === '1' ? 'Blocked' : 'Block',
        'danger-outline',
        () => {
          if (rec.linkEl) blockAnchorElement(rec.linkEl, rec.verdict);
          blockBtn.textContent = 'Blocked';
          blockBtn.disabled = true;
        }
      );
      if (rec.linkEl && rec.linkEl.dataset.phBlocked === '1') blockBtn.disabled = true;
      actions.push(openBtn, blockBtn, deepBtn);
      if (state.inspectMode) {
        actions.push(makeSmallBtn('Next', '', renderInspectHintBubble));
      } else {
        actions.push(menuBtn);
      }
    } else {
      actions.push(detailsBtn, deepBtn, menuBtn);
    }

    const kindTitle = rec.kind === 'screenshot'
      ? `${rec.platform || 'Screen'} Scan`
      : rec.kind === 'url'
        ? 'Website Safety'
        : rec.kind === 'sms'
          ? 'Text Safety'
          : 'Safety Check';
    const bodyChildren = [
      el('div', { className: 'verdict-row' }, [
        el('span', { className: `badge ${tierClass}`, textContent: `${friendlyVerdict} · ${rec.score}% risk` }),
      ]),
      el('div', { className: 'target-line', textContent: rec.target }),
    ];

    if (rec.lookalike) {
      bodyChildren.push(
        el('div', {
          className: 'lookalike-box',
          textContent: `Fake site mimicking ${rec.lookalike.matched_brand} (real: ${rec.lookalike.official_domain})`,
        })
      );
    }

    bodyChildren.push(
      el(
        'ul',
        { className: 'reasons-list' },
        rec.reasons.slice(0, 2).map((r) => {
          const sig = classifyOverlaySignal(r, rec);
          return el('li', {}, [
            el('span', { className: `sig-prefix ${sig.cls}`, textContent: sig.cls === 'sig-risk' ? '• ' : sig.cls === 'sig-safe' ? '✓ ' : '• ' }),
            el('span', { textContent: r }),
          ]);
        })
      ),
      el('div', { className: 'action-row' }, actions)
    );

    setBubbleContent(
      buildBubbleHeader(kindTitle),
      el('div', { className: 'bubble-body' }, bodyChildren)
    );
  }

  function renderDetailsBubble(rec) {
    openBubble('details');
    const copyBtn = makeSmallBtn('Copy', '', () => copyReport(rec, copyBtn));
    const backBtn = makeSmallBtn('Back', 'primary', () => renderVerdictBubble(rec));
    const deepBtn = makeSmallBtn('Detailed Reason', '', () => runDetailsOrExplain(rec, false, true));
    const chatBtn = makeSmallBtn('Ask', '', renderChatBubble);
    const friendlyVerdict = humanizeOverlayVerdict(rec.verdict, rec.isThreat, rec.score);

    const items = [];

    if (rec.explain) {
      const cleanRisk = (rec.explain.toward_phishing || []).filter((f) => !isNoiseFeature(f.feature));
      const cleanSafe = (rec.explain.toward_legitimate || []).filter((f) => !isNoiseFeature(f.feature));
      const riskFeats = (cleanRisk.length ? cleanRisk : (rec.explain.toward_phishing || [])).slice(0, 3);
      const safeFeats = cleanSafe.slice(0, 1);

      items.push(
        el('div', { className: 'xai-block' }, [
          el('div', {
            className: 'xai-title',
            textContent: `${friendlyVerdict} (${rec.score}% risk)`,
          }),
          ...riskFeats.map((f) =>
            el('div', { className: 'xai-item' }, [
              el('span', { textContent: humanizeOverlayFeature(f.feature) }),
              el('span', { className: 'xai-val-risk', textContent: Number(f.contribution) >= 1.5 ? 'High' : 'Risk' }),
            ])
          ),
          ...safeFeats.map((f) =>
            el('div', { className: 'xai-item' }, [
              el('span', { textContent: humanizeOverlayFeature(f.feature) }),
              el('span', { className: 'xai-val-safe', textContent: 'Safe' }),
            ])
          ),
        ])
      );
    }

    if (rec.reasons && rec.reasons.length) {
      items.push(
        el(
          'ul',
          { className: 'reasons-list' },
          rec.reasons.slice(0, 2).map((r) => {
            const sig = classifyOverlaySignal(r, rec);
            return el('li', {}, [
              el('span', { className: `sig-prefix ${sig.cls}`, textContent: sig.cls === 'sig-risk' ? '• ' : '✓ ' }),
              el('span', { textContent: r }),
            ]);
          })
        )
      );
    }

    if (rec.detailed && Array.isArray(rec.detailed.layer_results)) {
      const techBox = el('details', { className: 'tech-details' }, [
        el('summary', { textContent: `All checks (${rec.detailed.layer_results.length})` }),
        ...rec.detailed.layer_results.map((lr) =>
          el('div', { className: 'xai-item' }, [
            el('span', { textContent: humanizeOverlayLayer(lr.layer) }),
            el('span', { textContent: `${Math.round(lr.risk_score || 0)}%` }),
          ])
        ),
      ]);
      items.push(techBox);
    }

    items.push(el('div', { className: 'action-row' }, [backBtn, deepBtn, copyBtn, chatBtn]));

    setBubbleContent(
      buildBubbleHeader('Why This Score'),
      el('div', { className: 'bubble-body' }, items)
    );
  }

  function describeFeatureInDepth(feat) {
    const raw = String(feat || '');
    const colon = raw.indexOf(':');
    const kind = colon === -1 ? '' : raw.slice(0, colon);
    const name = colon === -1 ? raw : raw.slice(colon + 1);
    const detailsMap = {
      host_entropy: 'The site name mixes unusual characters or patterns. Scam sites often generate random web names.',
      url_entropy: 'The full web link has irregular character patterns common in temporary scam links.',
      url_length: 'Very long links are sometimes used to hide real destinations or tracking tokens.',
      host_length: 'Long domain names can indicate extra spoof words added to trick users.',
      n_digits_ratio: 'A high number of digits inside a link often points to auto-generated URLs or IDs.',
      has_port: 'The link specifies a non-standard server port instead of normal web traffic.',
      suspicious_tld: 'The web ending (.tk, .xyz, .top, etc.) is frequently abused by disposable phishing pages.',
      is_ip: 'Uses raw IP numbers instead of a registered website name — a major warning sign.',
      has_https: 'Uses encrypted HTTPS connection between your browser and the site.',
      is_https: 'Uses encrypted HTTPS connection.',
    };
    if (kind === 'lex' && detailsMap[name]) {
      return `${humanizeOverlayFeature(raw)} — ${detailsMap[name]}`;
    }
    if (kind === 'word') {
      return `Contains keyword "${name}" — the AI checks common web words that frequently appear in phishing vs. safe links.`;
    }
    return `${humanizeOverlayFeature(raw)} — contributed to how the AI judged this web address.`;
  }

  function renderDeepReasonBubble(rec) {
    openBubble('deep');
    const backBtn = makeSmallBtn('Summary', 'primary', () => renderVerdictBubble(rec));
    const whyBtn = makeSmallBtn('Quick Why', '', () => renderDetailsBubble(rec));
    const copyBtn = makeSmallBtn('Copy', '', () => copyReport(rec, copyBtn));
    const friendlyVerdict = humanizeOverlayVerdict(rec.verdict, rec.isThreat, rec.score);

    const tierMeaning = rec.score >= 80
      ? 'This item triggered critical danger indicators and strongly resembles a phishing or scam attempt. Do not enter passwords, OTPs, or payment details.'
      : rec.isThreat || rec.score >= 50
        ? 'Multiple suspicious patterns were found. Treat links, forms, or urgent requests here with high caution.'
        : rec.score >= 30
          ? 'Most checks passed, though a few minor clues (like hosting style or link length) raised slight caution.'
          : 'Overall safety is good. Even safe sites can carry small baseline points for technical patterns like link length or hosting domain, so staying under 30% means no dangerous phishing traits were found.';

    const sections = [
      el('div', { className: 'xai-block' }, [
        el('div', { className: 'xai-title', textContent: `${friendlyVerdict} · ${rec.score}% Overall Risk` }),
        el('p', { className: 'deep-p', textContent: tierMeaning }),
        el('div', { className: 'target-line', style: { marginBottom: '0' }, textContent: rec.target }),
      ]),
    ];

    if (rec.lookalike) {
      sections.push(
        el('div', { className: 'deep-section' }, [
          el('div', { className: 'deep-h', textContent: 'Fake Brand / Lookalike Analysis' }),
          el('p', {
            className: 'deep-p',
            textContent: `This web address closely imitates ${rec.lookalike.matched_brand} using "${rec.lookalike.technique}". The verified real site is ${rec.lookalike.official_domain}.`,
          }),
        ])
      );
    }

    if (rec.kind === 'screenshot') {
      sections.push(
        el('div', { className: 'deep-section' }, [
          el('div', { className: 'deep-h', textContent: `Screenshot Scan (${rec.platform || 'Screen'})` }),
          el('p', {
            className: 'deep-p',
            textContent: rec.sender
              ? `Read screen text via ${(rec.sourceUsed || 'OCR').replace('_', ' ')}. Detected sender: ${rec.sender}.`
              : `Read visible screen text via ${(rec.sourceUsed || 'OCR').replace('_', ' ')}.`,
          }),
          ...(rec.ocrText ? [el('div', { className: 'ocr-preview', textContent: rec.ocrText.slice(0, 600) })] : []),
        ])
      );
      if (rec.extractedUrls && rec.extractedUrls.length) {
        sections.push(
          el('div', { className: 'deep-section' }, [
            el('div', { className: 'deep-h', textContent: `Links Found on Screen (${rec.extractedUrls.length})` }),
            el(
              'ul',
              { className: 'deep-list' },
              rec.extractedUrls.map((u) =>
                el('li', {
                  textContent: `${u.url} — ${Math.round(u.risk_score || 0)}% risk (${(u.reasons || []).slice(0, 2).join('; ') || (u.is_suspicious ? 'Suspicious' : 'Clean')})`,
                })
              )
            ),
          ])
        );
      }
    }

    const allReasons = [
      ...(rec.detailedReasons || []),
      ...(rec.reasons || []),
    ];
    const uniqueReasons = Array.from(new Set(allReasons.filter(Boolean)));
    if (uniqueReasons.length) {
      sections.push(
        el('div', { className: 'deep-section' }, [
          el('div', { className: 'deep-h', textContent: 'Every Finding & Triggered Rule' }),
          el('ul', { className: 'deep-list' }, uniqueReasons.map((r) => el('li', { textContent: r }))),
        ])
      );
    }

    if (rec.explain) {
      const riskFeats = (rec.explain.toward_phishing || []).filter((f) => !isNoiseFeature(f.feature)).slice(0, 4);
      const safeFeats = (rec.explain.toward_legitimate || []).filter((f) => !isNoiseFeature(f.feature)).slice(0, 3);
      if (riskFeats.length || safeFeats.length) {
        sections.push(
          el('div', { className: 'deep-section' }, [
            el('div', { className: 'deep-h', textContent: 'Detailed AI Signal Breakdown' }),
            ...(riskFeats.length
              ? [
                el('p', { className: 'deep-p', style: { color: 'var(--danger)', fontWeight: '700' }, textContent: 'Risk factors noticed:' }),
                el('ul', { className: 'deep-list' }, riskFeats.map((f) => el('li', { textContent: describeFeatureInDepth(f.feature) }))),
              ]
              : []),
            ...(safeFeats.length
              ? [
                el('p', { className: 'deep-p', style: { color: 'var(--safe)', fontWeight: '700' }, textContent: 'Safety signals noticed:' }),
                el('ul', { className: 'deep-list' }, safeFeats.map((f) => el('li', { textContent: describeFeatureInDepth(f.feature) }))),
              ]
              : []),
          ])
        );
      }
    }

    if (rec.detailed && Array.isArray(rec.detailed.layer_results) && rec.detailed.layer_results.length) {
      sections.push(
        el('div', { className: 'deep-section' }, [
          el('div', { className: 'deep-h', textContent: `All ${rec.detailed.layer_results.length} Security Check Layers` }),
          el(
            'ul',
            { className: 'deep-list' },
            rec.detailed.layer_results.map((lr) => {
              const flagText = Array.isArray(lr.flags) && lr.flags.length ? `: ${lr.flags.join('; ')}` : ': No threats flagged';
              return el('li', { textContent: `${humanizeOverlayLayer(lr.layer)} (${Math.round(lr.risk_score || 0)}% risk)${flagText}` });
            })
          ),
        ])
      );
    }

    const advice = (rec.recommendations && rec.recommendations.length)
      ? rec.recommendations
      : rec.isThreat
        ? [
          'Do not click login, payment, or KYC links from this page/message.',
          'Never share passwords, PINs, or OTPs.',
          'If you already shared money or OTP in India, call 1930 or visit cybercrime.gov.in immediately.',
        ]
        : [
          'This looks safe, though always double-check the web address before entering passwords or banking details.',
        ];
    sections.push(
      el('div', { className: 'deep-section' }, [
        el('div', { className: 'deep-h', textContent: 'Recommended Next Steps' }),
        el('ul', { className: 'deep-list' }, advice.map((a) => el('li', { textContent: a }))),
      ]),
      el('div', { className: 'action-row', style: { marginTop: '6px' } }, [backBtn, whyBtn, copyBtn])
    );

    setBubbleContent(
      buildBubbleHeader('Detailed Reason'),
      el('div', { className: 'bubble-body' }, sections)
    );
  }

  function makeSmallBtn(label, extraClass, onClick) {
    const btn = el('button', {
      type: 'button',
      className: `small-btn ${extraClass}`.trim(),
      textContent: label,
    });
    btn.addEventListener('click', onClick);
    return btn;
  }

  // --- Secondary Chat Window inside Bubble (Transcript Style) ---
  function renderChatBubble() {
    openBubble('chat');
    if (!state.chatLog.length) {
      state.chatLog.push({
        role: 'bot',
        text: 'Kitsune Guard terminal chat ready.',
        details: [
          'try "test http://sbi-kyc-demo.invalid/verify"',
          'try "sms URGENT KYC blocked", "get report", or "explain"',
        ],
      });
    }

    const logEl = el('div', { className: 'chat-log' });
    for (const msg of state.chatLog) {
      const marker = msg.role === 'user' ? '>' : '\u25cf';
      const children = [
        el('div', { className: 'chat-line' }, [
          el('span', { className: 'chat-marker', textContent: marker }),
          el('span', { className: 'chat-text', textContent: msg.text }),
        ]),
      ];
      if (Array.isArray(msg.details)) {
        for (const d of msg.details) {
          children.push(
            el('div', { className: 'chat-branch' }, [
              el('span', { textContent: '\u2514' }),
              el('span', { textContent: String(d) }),
            ])
          );
        }
      }
      logEl.appendChild(el('div', { className: `chat-msg ${msg.role}` }, children));
    }

    const input = el('input', {
      type: 'text',
      className: 'text-input',
      placeholder: 'Type command…',
      'aria-label': 'Chat command input',
    });
    const sendBtn = el('button', { type: 'submit', className: 'small-btn primary', textContent: '[ Send ]' });
    const form = el('form', { className: 'chat-form' }, [
      el('div', { className: 'chat-prompt-box' }, [
        el('span', { className: 'chat-marker', textContent: '>' }),
        input,
      ]),
      sendBtn,
    ]);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cmd = input.value.trim();
      if (!cmd) return;
      input.value = '';
      await runChatCommand(cmd);
    });

    const curTheme = state.prefs.theme === 'light' ? 'light' : 'dark';
    setBubbleContent(
      buildBubbleHeader('Transcript chat'),
      el('div', { className: 'bubble-body' }, [
        logEl,
        form,
        el('div', { className: 'action-row', style: { marginTop: '7px' } }, [
          makeSmallBtn('[ get report ]', '', () => executeCommandInput('get report', 'chat')),
          makeSmallBtn('[ explain ]', '', () => executeCommandInput('explain', 'chat')),
          makeSmallBtn('[ test .invalid ]', '', () => executeCommandInput('test http://sbi-kyc-demo.invalid/verify', 'chat')),
          makeSmallBtn('[ menu ]', '', renderMenuBubble),
        ]),
        el('footer', { className: 'chat-footer' }, [
          el('span', { textContent: `\u25cf localhost:5000 · ${curTheme}` }),
          el('span', { textContent: 'Esc close · Enter send' }),
        ]),
      ])
    );
    logEl.scrollTop = logEl.scrollHeight;
    setTimeout(() => input.focus(), 20);
  }

  async function runChatCommand(cmd) {
    return executeCommandInput(cmd, 'chat');
  }

  // --- Pointer Drag & Click ---
  function setupInteractions() {
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;
    let moved = false;
    let handledPointer = false;

    function toggleFromButton() {
      const woke = recordInteraction(Date.now(), { wake: true });
      if (state.prefs.minimized) {
        savePrefs({ minimized: false });
        applyPrefsToDom();
        renderMenuBubble();
        return;
      }
      if (state.view !== 'closed') {
        closeBubble();
        return;
      }
      if (woke) {
        renderMenuBubble();
        return;
      }
      if (state.foxState === 'click') return;

      const canPlayHop =
        !state.prefs.reduceMotion &&
        STATE_PRIORITY.click >= (STATE_PRIORITY[state.foxState] || 10);
      if (canPlayHop) {
        setFoxState('click', { force: false, onClickDone: renderMenuBubble });
      } else {
        renderMenuBubble();
      }
    }

    petBtn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      recordInteraction(Date.now(), { wake: true });
      state.dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      const rect = wrap.getBoundingClientRect();
      origLeft = rect.left;
      origTop = rect.top;
      petBtn.setPointerCapture(e.pointerId);
    });

    petBtn.addEventListener('pointermove', (e) => {
      if (!state.dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        if (!moved) {
          moved = true;
          setFoxState('dragging', { force: true, note: 'Moving…' });
        }
      }
      if (!moved) return;
      const { x, y } = clampPosition(origLeft + dx, origTop + dy);
      wrap.style.left = `${x}px`;
      wrap.style.top = `${y}px`;
      positionBubble(x, y);
    });

    petBtn.addEventListener('pointerup', (e) => {
      if (!state.dragging) return;
      state.dragging = false;
      try { petBtn.releasePointerCapture(e.pointerId); } catch { }
      if (moved) {
        handledPointer = true;
        setTimeout(() => { handledPointer = false; }, 50);
        const rect = wrap.getBoundingClientRect();
        savePrefs({ x: Math.round(rect.left), y: Math.round(rect.top) });
        restoreUnderlyingState();
        return;
      }
      handledPointer = true;
      setTimeout(() => { handledPointer = false; }, 50);
      toggleFromButton();
    });

    petBtn.addEventListener('click', () => {
      if (handledPointer) return;
      toggleFromButton();
    });

    headNoteOpenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.lastRecord) {
        renderVerdictBubble(state.lastRecord);
      } else {
        renderMenuBubble();
      }
    });

    headNoteCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.headNoticeDismissedUrl = (state.headNotice && state.headNotice.url) || window.location.href;
      syncHeadNotice();
    });

    const scheduleSpaAutoScan = () => {
      clearTimeout(state.autoPageTimer);
      state.autoPageTimer = setTimeout(() => {
        if (window.location.href !== state.lastAutoScannedUrl) {
          runAutoPageScan(window.location.href);
        }
      }, 650);
    };
    window.addEventListener('popstate', scheduleSpaAutoScan);
    window.addEventListener('hashchange', scheduleSpaAutoScan);
    window.addEventListener('click', () => {
      setTimeout(() => {
        if (window.location.href !== state.lastAutoScannedUrl) {
          scheduleSpaAutoScan();
        }
      }, 900);
    }, { passive: true });

    window.addEventListener('ph-kitsune-toggle', () => {
      if (state.prefs.hidden) {
        savePrefs({ hidden: false, minimized: false });
        applyPrefsToDom();
      }
      if (state.view === 'closed') renderMenuBubble();
      else closeBubble();
    });

    window.addEventListener('resize', applyPosition);

    function isEditableTarget(e) {
      const path = e.composedPath ? e.composedPath() : [e.target];
      for (const node of path) {
        if (!node || !node.tagName) continue;
        const tag = node.tagName.toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (node.isContentEditable) return true;
        if (node.getAttribute && node.getAttribute('role') === 'textbox') return true;
      }
      return false;
    }

    // Feature 2: Shift+0 hotkey & Escape exit
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          if (state.inspectMode) {
            setInspectMode(false);
            return;
          }
          if (state.view !== 'closed') {
            closeBubble();
            petBtn.focus();
          }
          return;
        }
        if (isEditableTarget(e)) return;
        if (e.code === 'Digit0' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setInspectMode(!state.inspectMode);
        } else if (e.code === 'Digit9' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          runSmartHotkeyScan();
        }
      },
      true
    );

    // Highlight hovered link inside Shadow DOM during Inspect Mode
    window.addEventListener(
      'mousemove',
      (e) => {
        if (!state.inspectMode) return;
        const path = e.composedPath ? e.composedPath() : [e.target];
        if (path.includes(host)) {
          hoverRing.hidden = true;
          return;
        }
        const targetEl = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
        const link = targetEl && targetEl.closest ? targetEl.closest('a[href]') : null;
        if (!link) {
          hoverRing.hidden = true;
          state.hoveredLink = null;
          return;
        }
        state.hoveredLink = link;
        const rect = link.getBoundingClientRect();
        hoverRing.style.left = `${Math.round(rect.left - 3)}px`;
        hoverRing.style.top = `${Math.round(rect.top - 3)}px`;
        hoverRing.style.width = `${Math.round(rect.width + 6)}px`;
        hoverRing.style.height = `${Math.round(rect.height + 6)}px`;
        hoverRing.hidden = false;
      },
      { passive: true }
    );

    // Capture-phase click interception so inspected or blocked links NEVER open/navigate
    window.addEventListener(
      'click',
      (e) => {
        const path = e.composedPath ? e.composedPath() : [e.target];
        if (path.includes(host)) return;

        const targetEl = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
        const link = targetEl && targetEl.closest ? targetEl.closest('a[href]') : null;

        if (link && link.dataset.phBlocked === '1') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          return;
        }

        if (!state.inspectMode) return;
        if (!link) return;

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const targetUrl = link.href;
        const linkRect = link.getBoundingClientRect();

        if (!state.prefs.inspectKeepChecking) {
          setInspectMode(false);
        } else {
          hoverRing.hidden = true;
        }

        if (!/^https?:\/\//i.test(targetUrl)) {
          moveFoxNearRect(linkRect);
          renderError(`Non-HTTP link (${targetUrl.split(':')[0]}:) is not checked by URL scanner.`, 'idle');
          return;
        }

        runUrlCheck(targetUrl, { linkEl: link, linkRect, fromInspect: true });
      },
      true
    );

    // Feature 3: Auto mode debounced link hover shield (off by default)
    function positionAutoBadge(link) {
      if (!link) return;
      const rect = link.getBoundingClientRect();
      const top = rect.top > 34 ? rect.top - 28 : rect.bottom + 6;
      const left = Math.max(8, Math.min(window.innerWidth - 240, rect.left));
      autoBadge.style.left = `${Math.round(left)}px`;
      autoBadge.style.top = `${Math.round(top)}px`;
    }

    function showAutoBadge(link, text, tierClass = '') {
      clearTimeout(state.autoHideTimer);
      autoBadge.className = `auto-badge ${tierClass}`.trim();
      autoBadge.textContent = text;
      positionAutoBadge(link);
      autoBadge.hidden = false;
    }

    function showCachedOrRunAutoScan(link) {
      if (!state.prefs.autoMode || state.inspectMode || !link) return;
      const url = link.href;
      if (!/^https?:\/\//i.test(url)) return;

      if (state.urlCache.has(url)) {
        const cached = state.urlCache.get(url);
        const tier = cached.isThreat ? (cached.score >= 80 ? 'danger' : 'warning') : cached.score >= 30 ? 'warning' : 'safe';
        const look = cached.lookalike ? ` · ${cached.lookalike.matched_brand} spoof` : '';
        showAutoBadge(link, `${cached.verdict} · ${cached.score}%${look}`, tier);
        state.lastRecord = cached;
        return;
      }

      if (state.autoPausedReason) {
        showAutoBadge(link, state.autoPausedReason, 'offline');
        return;
      }

      if (state.autoScanCount >= AUTO_SCAN_CAP) {
        showAutoBadge(link, `Auto limit (${AUTO_SCAN_CAP}/page) — use Shift+0`, 'offline');
        return;
      }

      const now = Date.now();
      const elapsed = now - state.lastAutoApiAt;
      if (elapsed < AUTO_COOLDOWN_MS) {
        clearTimeout(state.autoTimer);
        state.autoTimer = setTimeout(() => showCachedOrRunAutoScan(link), AUTO_COOLDOWN_MS - elapsed);
        return;
      }

      state.autoScanCount += 1;
      state.lastAutoApiAt = Date.now();
      showAutoBadge(link, 'Kitsune checking…', '');
      setMood('thinking', 'Auto-checking hovered link…');

      sendBgMessage({ action: 'kitsuneCheckUrl', url }).then((resp) => {
        if (!resp.ok) {
          if (resp.status === 429) {
            state.autoPausedReason = 'Rate limited — paused';
          } else if (resp.errorType === 'offline' || resp.errorType === 'auth') {
            state.autoPausedReason = "I can't reach my brain";
          }
          setMood('offline', "I can't reach my brain");
          if (state.autoCurrentLink === link) {
            showAutoBadge(link, state.autoPausedReason || "I can't reach my brain", 'offline');
          }
          return;
        }

        const rec = normalizeCheckRecord(url, resp.data, 'url');
        state.urlCache.set(url, rec);
        state.lastRecord = rec;
        const tier = rec.isThreat ? (rec.score >= 80 ? 'danger' : 'warning') : rec.score >= 30 ? 'warning' : 'safe';
        setMood(tier, `Hover: ${rec.verdict} (${rec.score}%)`);
        if (state.autoCurrentLink === link && state.prefs.autoMode) {
          const look = rec.lookalike ? ` · ${rec.lookalike.matched_brand} spoof` : '';
          showAutoBadge(link, `${rec.verdict} · ${rec.score}%${look}`, tier);
        }
      });
    }

    window.addEventListener(
      'mouseover',
      (e) => {
        if (!state.prefs.autoMode || state.inspectMode) return;
        const path = e.composedPath ? e.composedPath() : [e.target];
        if (path.includes(host)) return;
        const targetEl = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
        const link = targetEl && targetEl.closest ? targetEl.closest('a[href]') : null;
        if (!link || !/^https?:\/\//i.test(link.href)) return;
        if (state.autoCurrentLink === link) return;

        state.autoCurrentLink = link;
        clearTimeout(state.autoTimer);
        clearTimeout(state.autoHideTimer);

        if (state.urlCache.has(link.href)) {
          showCachedOrRunAutoScan(link);
          return;
        }
        state.autoTimer = setTimeout(() => {
          if (state.autoCurrentLink === link) showCachedOrRunAutoScan(link);
        }, AUTO_HOVER_DELAY_MS);
      },
      { passive: true }
    );

    window.addEventListener(
      'mouseout',
      (e) => {
        if (!state.autoCurrentLink) return;
        const related = e.relatedTarget;
        if (related && state.autoCurrentLink.contains(related)) return;
        clearTimeout(state.autoTimer);
        state.autoCurrentLink = null;
        state.autoHideTimer = setTimeout(() => {
          if (!state.autoCurrentLink) autoBadge.hidden = true;
        }, 250);
      },
      { passive: true }
    );

    // Wake sleeping fox when mouse moves nearby; pause loop when tab is hidden
    let lastMoveCheckAt = 0;
    window.addEventListener(
      'mousemove',
      (e) => {
        const now = Date.now();
        if (now - lastMoveCheckAt < 120) return;
        lastMoveCheckAt = now;
        if (state.prefs.hidden || state.prefs.minimized) return;
        const rect = petBtn.getBoundingClientRect();
        const nearFox =
          e.clientX >= rect.left - WAKE_PROXIMITY_PX &&
          e.clientX <= rect.right + WAKE_PROXIMITY_PX &&
          e.clientY >= rect.top - WAKE_PROXIMITY_PX &&
          e.clientY <= rect.bottom + WAKE_PROXIMITY_PX;
        if (nearFox) {
          recordInteraction(now, { wake: true });
        }
      },
      { passive: true }
    );

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        state.pausedAt = Date.now();
        stopMasterLoop();
        blinkLeft.hidden = true;
        blinkRight.hidden = true;
        return;
      }
      const now = Date.now();
      if (state.pausedAt > 0) {
        const gap = Math.max(0, now - state.pausedAt);
        state.pausedAt = 0;
        if (state.scanNextAt > 0) state.scanNextAt += gap;
        if (state.safeExpiresAt > 0) state.safeExpiresAt += gap;
        if (state.clickNextAt > 0) state.clickNextAt += gap;
        if (state.idleVarietyUntil > 0) state.idleVarietyUntil += gap;
        if (state.nextIdleVarietyAt > 0) state.nextIdleVarietyAt += gap;
        if (state.nextBlinkAt > 0) state.nextBlinkAt += gap;
        if (state.blinkEndsAt > 0) state.blinkEndsAt += gap;
        if (state.demoNextAt > 0) state.demoNextAt += gap;
        state.lastInteractionAt += gap;
      }
      ensureMasterLoop();
    });

    try {
      const mql = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
      if (mql && typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', (ev) => {
          savePrefs({ reduceMotion: Boolean(ev.matches) });
          applyPrefsToDom();
        });
      }
    } catch {
      // Ignore matchMedia listener errors
    }

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[PREFS_KEY]) {
          state.prefs = { ...DEFAULT_PREFS, ...(changes[PREFS_KEY].newValue || {}) };
          applyPrefsToDom();
        }
      });
    } catch {
      // Ignore if storage listener unavailable
    }
  }

  // --- Initialize ---
  async function init() {
    mountHost();
    preloadAllSprites();
    state.prefs = await loadPrefs();
    state.lastInteractionAt = Date.now();
    setFoxState('idle', { force: true });
    applyPrefsToDom();
    setupInteractions();
    ensureMasterLoop();
    setTimeout(() => {
      runAutoPageScan(window.location.href);
    }, 350);
  }

  init();
})();
