(() => {
  'use strict';

  const STORAGE_KEYS = {
    apiKey: 'ph_workbench_api_key',
    theme: 'ph_workbench_theme',
    history: 'ph_workbench_history_v1',
    nudgeDismissed: 'ph_workbench_nudge_dismissed',
  };

  const GLYPH_SPEC = [
    { key: 'bullet', char: '\u25CF', fallback: '*' },
    { key: 'branch', char: '\u23BF', fallback: '\u2514' },
    { key: 'spin', char: '\u273B', fallback: '*' },
    { key: 'prompt', char: '\u276F', fallback: '>' },
    { key: 'check', char: '\u2713', fallback: 'ok' },
    { key: 'block', char: '\u2588', fallback: '#' },
  ];

  const GLYPHS = {
    bullet: '*',
    branch: '\u2514',
    spin: '*',
    prompt: '>',
    check: 'ok',
    block: '#',
  };

  function detectGlyphSupport() {
    const report = {};
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 48;
      const ctx = canvas.getContext('2d');
      const font = getComputedStyle(document.body).fontFamily || 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
      ctx.font = `24px ${font}`;
      const cellW = ctx.measureText('M').width || 14;

      function measureDiffAndWidth(ch) {
        ctx.clearRect(0, 0, 48, 48);
        ctx.fillStyle = '#000';
        ctx.fillText(ch, 6, 30);
        const a = ctx.getImageData(0, 0, 48, 48).data.slice();
        ctx.clearRect(0, 0, 48, 48);
        ctx.fillText('\uFFFF', 6, 30);
        const b = ctx.getImageData(0, 0, 48, 48).data;
        let diff = 0;
        for (let i = 3; i < a.length; i += 4) {
          if (a[i] !== b[i]) diff++;
        }
        const w = ctx.measureText(ch).width;
        return { differs: diff > 4, w, nativeWidthOk: Math.abs(w - cellW) <= 2.0 };
      }

      for (const spec of GLYPH_SPEC) {
        const res = measureDiffAndWidth(spec.char);
        // If glyph renders as tofu or drops out of the monospace grid (e.g. 21px fallback for U+23BF/U+273B), use ASCII/CP437 fallback
        const usable = res.differs && (spec.key === 'branch' || spec.key === 'spin' ? res.nativeWidthOk : true);
        GLYPHS[spec.key] = usable ? spec.char : spec.fallback;
        report[spec.key] = {
          glyph: spec.char,
          used: GLYPHS[spec.key],
          fallbackApplied: !usable,
          widthPx: Math.round(res.w),
          cellWidthPx: Math.round(cellW),
        };
      }
      // Also probe ASCII-box fallback '└' itself on Linux/macOS minimal setups
      const brFallback = measureDiffAndWidth('\u2514');
      if (!brFallback.differs && GLYPHS.branch === '\u2514') {
        GLYPHS.branch = '└';
      }
    } catch {
      // Retain default safe fallbacks
    }
    window.__phGlyphReport = report;
    document.querySelectorAll('[data-glyph="branch"]').forEach((node) => {
      node.textContent = GLYPHS.branch;
    });
    const bulletEl = $('transcriptBulletGlyph');
    if (bulletEl) bulletEl.textContent = GLYPHS.bullet;
    const statusDot = $('serverStatusDot');
    if (statusDot) statusDot.textContent = GLYPHS.bullet;
  }

  const FOX_SPINNER_VERBS = ['Sniffing', 'Tracking', 'Pouncing', 'Digging'];
  let spinnerTimer = null;
  let spinnerTick = 0;
  let spinnerStartedAt = 0;

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function startSpinner() {
    clearInterval(spinnerTimer);
    spinnerTick = 0;
    spinnerStartedAt = Date.now();
    const glyphEl = $('scanSpinnerGlyph');
    const verbEl = $('scanSpinnerVerb');
    const secEl = $('scanElapsedSec');
    if (!glyphEl || !verbEl || !secEl) return;

    if (prefersReducedMotion()) {
      glyphEl.textContent = '*';
      verbEl.textContent = 'Scanning';
      secEl.textContent = '0';
      return;
    }

    const frames = [GLYPHS.spin, '+', 'x', 'o'];
    const update = () => {
      glyphEl.textContent = frames[spinnerTick % frames.length];
      verbEl.textContent = FOX_SPINNER_VERBS[Math.floor(spinnerTick / 3) % FOX_SPINNER_VERBS.length];
      secEl.textContent = String(Math.floor((Date.now() - spinnerStartedAt) / 1000));
      spinnerTick += 1;
    };
    update();
    spinnerTimer = setInterval(update, 260);
  }

  function stopSpinner() {
    clearInterval(spinnerTimer);
    spinnerTimer = null;
  }

  const PRESETS = {
    url: [
      { label: 'SBI KYC Spoof', value: 'http://sbi-kyc-update.invalid/login' },
      { label: 'Paytm Lookalike', value: 'https://paytm-refund-claim.invalid/upi' },
      { label: 'Official HDFC', value: 'https://www.hdfcbank.com/' },
      { label: 'Cyrillic IDN Spoof', value: 'https://sbі.co.in/login' },
    ],
    sms: [
      {
        label: 'SBI KYC Freeze',
        value: 'URGENT: Your SBI YONO account will be suspended today. Update KYC immediately at http://sbi-kyc-update.invalid/login',
      },
      {
        label: 'Electricity Cut + Link',
        value: 'Dear Consumer your electricity power will be disconnected tonight at 9:30 PM. Verify bill at http://power-bill-pay.invalid',
      },
      {
        label: 'Genuine Bank Alert',
        value: 'Rs. 450.00 debited from A/C XX1234 on 27-11 for grocery store purchase. If not you, visit https://www.hdfcbank.com/',
      },
    ],
    email: [
      {
        label: 'Fake KYC Urgent Email',
        sender: 'security@sbi-alerts-verify.tk',
        subject: 'URGENT Action Required: Account Suspended - Verify KYC',
        body: 'Dear Customer, your internet banking access has been restricted. Click here immediately to verify your account password and PAN details before midnight.',
      },
      {
        label: 'Normal Team Update',
        sender: 'colleague@company.com',
        subject: 'Project sync notes for Friday',
        body: 'Hi team, please review the sprint checklist before tomorrow morning standup. Thanks!',
      },
    ],
    lookalike: [
      { label: 'sbl.co.in (Homoglyph)', value: 'sbl.co.in' },
      { label: 'paytm-refund.tk', value: 'paytm-refund.tk' },
      { label: 'Brand Radar: sbi', value: 'sbi' },
      { label: 'Brand Radar: phonepe', value: 'phonepe' },
      { label: 'Official: icicibank.com', value: 'icicibank.com' },
    ],
  };

  const state = {
    mode: 'url',
    history: loadJson(STORAGE_KEYS.history, []),
    historyFilter: 'all',
    activeReport: null,
    assistantOpen: false,
    mood: 'idle',
    layersCount: null,
  };

  // DOM helpers (safe, no innerHTML with untrusted content)
  const $ = (id) => document.getElementById(id);

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, val] of Object.entries(props)) {
      if (val === undefined || val === null) continue;
      if (key === 'className') node.className = val;
      else if (key === 'textContent') node.textContent = val;
      else if (key === 'dataset') Object.assign(node.dataset, val);
      else if (key === 'style' && typeof val === 'object') Object.assign(node.style, val);
      else node.setAttribute(key, String(val));
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child === null || child === undefined) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const banner = $('toastBanner');
    banner.textContent = msg;
    banner.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      banner.hidden = true;
    }, 3000);
  }

  // API client (auto-attaches X-API-Key if saved)
  async function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    const savedKey = (localStorage.getItem(STORAGE_KEYS.apiKey) || '').trim();
    if (savedKey) headers.set('X-API-Key', savedKey);
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(path, { ...options, headers });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (res.status === 401 || res.status === 403) {
      $('apiKeyDrawer').hidden = false;
      $('apiKeyToggleBtn').setAttribute('aria-expanded', 'true');
      throw new Error(data?.error || 'API key required (enter PH_API_KEY above)');
    }
    if (!res.ok) {
      throw new Error(data?.error || data?.reason || `Request failed (${res.status})`);
    }
    return data;
  }

  function getSpritePoseForMood(mood) {
    const spriteMap = {
      scanning: 'typing1',
      danger: 'shocked',
      warn: 'worried',
      safe: 'happy',
      offline: 'dizzy',
      idle: 'idle',
    };
    return spriteMap[mood] || 'idle';
  }

  function buildMascotSprite(mood = 'idle', px = 56) {
    return el('img', {
      src: `/ui/sprites/${getSpritePoseForMood(mood)}.png`,
      width: String(px),
      height: String(px),
      alt: '',
    });
  }

  function setMascotMood(mood, labelText) {
    state.mood = mood;
    const fabContainer = $('fabMascot');
    if (fabContainer) {
      fabContainer.dataset.mood = mood;
      fabContainer.replaceChildren(buildMascotSprite(mood, 56));
    }
    const drawerContainer = $('drawerMascot');
    if (drawerContainer) {
      drawerContainer.dataset.mood = mood;
      drawerContainer.replaceChildren(buildMascotSprite(mood, 36));
    }
    const welcomeSprite = $('welcomeFoxSprite');
    if (welcomeSprite) {
      const targetSrc = `/ui/sprites/${getSpritePoseForMood(mood)}.png`;
      if (!welcomeSprite.getAttribute('src')?.endsWith(targetSrc)) {
        welcomeSprite.setAttribute('src', targetSrc);
      }
    }
    if (labelText) {
      $('assistantMoodLabel').textContent = labelText;
    }
    const badge = $('fabStatusBadge');
    if (badge) badge.hidden = true;
  }

  function updateApiKeyStatus() {
    const badge = $('apiKeyStatusBadge');
    if (!badge) return;
    const saved = (localStorage.getItem(STORAGE_KEYS.apiKey) || '').trim();
    badge.textContent = saved ? 'Key: Configured' : 'Key: Open';
  }

  // Theme management (defaults to calm dark terminal CLI; switches light/dark via button or Alt+T)
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme) || 'dark';
    applyTheme(saved);
    $('themeToggleBtn').addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem(STORAGE_KEYS.theme, next);
    });
  }

  function applyTheme(theme) {
    const normalized = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = normalized;
    const toggleBtn = $('themeToggleBtn');
    if (toggleBtn) {
      toggleBtn.textContent = normalized === 'dark' ? '[ Theme: Dark ]' : '[ Theme: Light ]';
    }
    const footerTheme = $('footerThemeText');
    if (footerTheme) {
      footerTheme.textContent = `Theme: ${normalized}`;
    }
    const chatTheme = $('chatFooterTheme');
    if (chatTheme) {
      chatTheme.textContent = `Theme: ${normalized} · Esc close`;
    }
    const moon = $('themeIconMoon');
    const sun = $('themeIconSun');
    if (moon) moon.hidden = normalized === 'dark';
    if (sun) sun.hidden = normalized !== 'dark';
  }

  // Health & Model Info initialization
  async function refreshHealth() {
    const dot = $('serverStatusDot');
    const label = $('serverStatusLabel');
    const footerHealth = $('footerHealthText');
    try {
      const [healthRes, modelRes] = await Promise.allSettled([
        apiFetch('/health'),
        apiFetch('/model_info'),
      ]);

      if (healthRes.status === 'fulfilled') {
        const h = healthRes.value;
        const layers = h.layers_count ?? 0;
        state.layersCount = layers;
        $('kpiLayersCount').textContent = String(layers);
        dot.className = 'status-glyph online';
        const txt = `Online · ${layers} layers`;
        label.textContent = txt;
        if (footerHealth) footerHealth.textContent = `Server: ${txt}`;
        const chatHealth = $('chatFooterHealth');
        if (chatHealth) chatHealth.textContent = `${GLYPHS.bullet} Server: ${txt}`;
      } else {
        dot.className = 'status-glyph offline';
        label.textContent = 'Offline';
        if (footerHealth) footerHealth.textContent = 'Server: Offline';
        const chatHealth = $('chatFooterHealth');
        if (chatHealth) chatHealth.textContent = `${GLYPHS.bullet} Server: Offline`;
      }

      if (modelRes.status === 'fulfilled' && modelRes.value) {
        const m = modelRes.value;
        const acc = m.accuracy ?? m.test_accuracy ?? m.roc_auc;
        if (typeof acc === 'number') {
          const pct = acc <= 1 ? (acc * 100).toFixed(1) : acc.toFixed(1);
          $('modelAccuracyBadge').textContent = `Model: ${pct}% acc`;
        }
      }
    } catch {
      dot.className = 'status-glyph offline';
      label.textContent = 'Auth / Offline';
      if (footerHealth) footerHealth.textContent = 'Server: Auth / Offline';
    }
  }

  // Mode Tabs & Presets
  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.mode-pill').forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    for (const m of ['url', 'sms', 'email', 'lookalike']) {
      $(`panel-${m}`).hidden = m !== mode;
    }
    renderPresets(mode);
    $('formErrorBanner').hidden = true;
  }

  function renderPresets(mode) {
    const strip = $('presetStrip');
    strip.replaceChildren();
    const list = PRESETS[mode] || [];
    strip.appendChild(el('span', { className: 'field-label', style: { margin: '0 4px 0 0' }, textContent: 'Try:' }));
    for (const item of list) {
      const btn = el('button', { type: 'button', className: 'preset-btn', textContent: item.label });
      btn.addEventListener('click', () => {
        if (mode === 'url') $('urlInput').value = item.value;
        else if (mode === 'sms') $('smsInput').value = item.value;
        else if (mode === 'lookalike') $('lookalikeInput').value = item.value;
        else if (mode === 'email') {
          $('emailSenderInput').value = item.sender;
          $('emailSubjectInput').value = item.subject;
          $('emailBodyInput').value = item.body;
        }
      });
      strip.appendChild(btn);
    }
  }

  // Normalize & Execute Scans
  function normalizeUrlInput(raw) {
    const val = (raw || '').trim();
    if (!val) return '';
    return /^https?:\/\//i.test(val) ? val : `https://${val}`;
  }

  async function executeUrlScan(rawUrl) {
    const url = normalizeUrlInput(rawUrl);
    if (!url) throw new Error('Enter a URL to inspect.');

    const t0 = performance.now();
    const [checkRes, detailedRes, explainRes] = await Promise.allSettled([
      apiFetch(`/check_url?url=${encodeURIComponent(url)}`),
      apiFetch('/analyze_detailed', { method: 'POST', body: JSON.stringify({ url }) }),
      apiFetch(`/explain_url?url=${encodeURIComponent(url)}`),
    ]);

    if (checkRes.status === 'rejected' && detailedRes.status === 'rejected') {
      throw checkRes.reason || detailedRes.reason;
    }

    const check = checkRes.status === 'fulfilled' ? checkRes.value : {};
    const detailed = detailedRes.status === 'fulfilled' ? detailedRes.value : {};
    const explain = explainRes.status === 'fulfilled' ? explainRes.value : null;

    const finalRes = detailed.final_result || {};
    const riskScore = Math.round(
      Number(
        check.risk_percentage ??
        finalRes.risk_percentage ??
        (explain ? explain.phishing_probability * 100 : 0)
      )
    );
    const verdictRaw = String(check.verdict || finalRes.verdict || (riskScore >= 70 ? 'HIGH' : riskScore >= 40 ? 'SUSPICIOUS' : 'SAFE')).toUpperCase();
    const isSafe = typeof check.safe === 'boolean' ? check.safe : riskScore < 50;
    const lookalike = check.lookalike?.is_lookalike ? check.lookalike : (detailed.lookalike || check.lookalike || null);

    const reasons = [];
    if (check.reason) reasons.push(check.reason);
    if (Array.isArray(detailed.layer_results)) {
      for (const lr of detailed.layer_results) {
        for (const f of lr.flags || []) {
          if (!reasons.includes(f)) reasons.push(f);
        }
      }
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type: 'url',
      target: url,
      riskScore: Math.max(0, Math.min(100, riskScore)),
      verdict: isSafe && riskScore < 40 ? 'SAFE' : verdictRaw,
      isThreat: !isSafe || riskScore >= 50 || Boolean(lookalike?.is_lookalike),
      headline: isSafe
        ? 'No critical phishing threats detected for this URL'
        : lookalike?.is_lookalike
          ? `Lookalike impersonation targeting ${lookalike.matched_brand}`
          : 'Suspicious phishing indicators detected',
      reasons,
      recommendations: finalRes.recommendations || (isSafe ? ['Continue cautiously and verify HTTPS padlock on login pages.'] : ['Do not enter passwords, OTPs, or payment details on this link.']),
      lookalike,
      explain,
      layers: detailed.layer_results || [],
      ensemble: detailed.ensemble_result || null,
      subItems: [],
      elapsedMs: Math.round(performance.now() - t0),
      rawCheck: check,
    };
  }

  async function executeSmsScan(rawText) {
    const text = (rawText || '').trim();
    if (!text) throw new Error('Paste an SMS message to inspect.');

    const t0 = performance.now();
    const res = await apiFetch('/analyze_sms', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });

    const riskScore = Math.round(Number(res.risk_score ?? 0));
    const lookalikeUrl = (res.url_checks || []).find((u) => u.lookalike?.is_lookalike)?.lookalike || null;

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type: 'sms',
      target: text.length > 140 ? `${text.slice(0, 140)}…` : text,
      fullText: text,
      riskScore: Math.max(0, Math.min(100, riskScore)),
      verdict: String(res.verdict || (res.is_scam ? 'HIGH' : 'SAFE')).toUpperCase(),
      isThreat: Boolean(res.is_scam) || riskScore >= 50,
      headline: res.is_scam
        ? `Classified as ${res.label.toUpperCase()} (${Math.round((res.confidence || 0) * 100)}% model confidence)`
        : 'Message reads like normal legitimate SMS traffic',
      reasons: res.reasons || [],
      recommendations: res.is_scam
        ? [
            'Do not click links or call phone numbers listed inside this message.',
            'Never share OTP, Aadhaar, PAN, or UPI PIN via SMS links.',
            'Verify account alerts only inside your official bank app.',
          ]
        : ['Always verify unexpected payment requests independently.'],
      lookalike: lookalikeUrl,
      explain: null,
      layers: [],
      subItems: (res.url_checks || []).map((u) => ({
        title: u.url,
        meta: `Risk ${Math.round(u.risk_score || 0)}% · ${u.is_suspicious ? 'Suspicious' : 'Clean'}${u.lookalike?.is_lookalike ? ` · Spoofs ${u.lookalike.matched_brand}` : ''}`,
        suspicious: Boolean(u.is_suspicious),
      })),
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  async function executeEmailScan(sender, subject, body) {
    if (!subject.trim() && !body.trim()) {
      throw new Error('Provide an email subject or body to analyze.');
    }

    const t0 = performance.now();
    const res = await apiFetch('/analyze_email', {
      method: 'POST',
      body: JSON.stringify({ sender, subject, content: body }),
    });

    const riskScore = Math.round(Number(res.risk_score ?? 0));
    const isThreat = Boolean(res.is_phishing) || riskScore >= 50;
    const reasons = [];
    if (res.reason) reasons.push(res.reason);
    for (const t of res.threats || []) reasons.push(String(t));
    if (res.sender_analysis?.suspicious_indicators) {
      for (const s of res.sender_analysis.suspicious_indicators) reasons.push(s);
    }
    if (res.pattern_analysis?.matched_patterns) {
      for (const p of res.pattern_analysis.matched_patterns) reasons.push(`Pattern: ${p}`);
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type: 'email',
      target: `${subject || '(No subject)'}${sender ? ` — from ${sender}` : ''}`,
      riskScore: Math.max(0, Math.min(100, riskScore)),
      verdict: riskScore >= 75 ? 'CRITICAL' : isThreat ? 'HIGH' : riskScore >= 35 ? 'SUSPICIOUS' : 'SAFE',
      isThreat,
      headline: isThreat
        ? 'Email contains phishing or social-engineering signals'
        : 'Email passed phishing checks',
      reasons: [...new Set(reasons)],
      recommendations: res.recommendations || [],
      lookalike: null,
      explain: null,
      layers: [],
      subItems: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  async function executeLookalikeScan(rawTarget) {
    const domain = (rawTarget || '').trim();
    if (!domain) throw new Error('Enter a domain or protected brand name (e.g. sbi, paytm).');

    const t0 = performance.now();
    const res = await apiFetch(`/lookalike_check?domain=${encodeURIComponent(domain)}`);

    if (res.mode === 'brand_radar') {
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        type: 'lookalike',
        target: `${res.matched_brand} (Brand Radar)`,
        riskScore: 0,
        verdict: 'PROTECTED',
        isThreat: false,
        headline: `Monitoring ${res.variant_count} dnstwist typo & homoglyph permutations for ${res.matched_brand}`,
        reasons: [
          `Official domains: ${(res.official_domains || []).join(', ')}`,
          `Active techniques: omission, repetition, transposition, hyphenation, QWERTY typos, ASCII & Cyrillic homoglyphs, combosquatting.`,
        ],
        recommendations: ['Bookmark official bank domains and verify exact spelling before entering credentials.'],
        lookalike: null,
        explain: null,
        layers: [],
        subItems: (res.sample_lookalikes || []).map((s) => ({
          title: s.domain,
          meta: `Fuzzing vector: ${s.technique}`,
          suspicious: true,
        })),
        elapsedMs: Math.round(performance.now() - t0),
      };
    }

    const isLookalike = Boolean(res.is_lookalike);
    const isOfficial = Boolean(res.is_official);
    const riskScore = isLookalike ? 92 : isOfficial ? 2 : 18;

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type: 'lookalike',
      target: res.host || domain,
      riskScore,
      verdict: isLookalike ? 'HIGH' : isOfficial ? 'SAFE' : 'UNKNOWN',
      isThreat: isLookalike,
      headline: isLookalike
        ? `Spoofed ${res.matched_brand} domain via ${res.technique}`
        : isOfficial
          ? `Verified official domain for ${res.matched_brand}`
          : 'No Indian fintech brand impersonation matched',
      reasons: [
        isLookalike
          ? res.reason
          : isOfficial
            ? `Exact match with official ${res.matched_brand} infrastructure.`
            : `Not a known lookalike of the ${res.protected_brands_count || 18} protected Indian bank/UPI brands.`,
      ],
      recommendations: isLookalike
        ? [`Navigate directly to the official domain (${(res.official_domains || [res.official_domain]).join(', ')}) instead.`]
        : [],
      lookalike: isLookalike ? res : null,
      explain: null,
      layers: [],
      subItems: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  function classifySignal(text, record) {
    const s = String(text || '').toLowerCase();
    const isRiskWord = /(phish|spoof|impersonat|suspicious|urgent|blocked|suspend|kyc|risk|critical|high|fake|homoglyph|mismatch|typosquat|malicious|ip address|untrusted|expired|no https)/.test(s);
    const isSafeWord = /(official|verified|legitimate|clean|low risk|no phishing|passed|safe|valid https)/.test(s);
    if (isRiskWord || (record.isThreat && !isSafeWord)) {
      return { cls: 'risk', prefix: '[!] RISK:' };
    }
    if (isSafeWord || (!record.isThreat && record.riskScore < 30)) {
      return { cls: 'pass', prefix: `[${GLYPHS.check}] PASS:` };
    }
    return { cls: 'note', prefix: '[i] NOTE:' };
  }

  // Render Report in Primary Panel (Transcript + Text Risk Bar)
  function renderReport(record) {
    stopSpinner();
    state.activeReport = record;
    $('emptyState').hidden = true;
    $('scanSkeleton').hidden = true;
    const card = $('reportContainer');
    card.hidden = false;

    const score = Math.max(0, Math.min(100, Math.round(Number(record.riskScore) || 0)));

    let tier = 'safe';
    if (score >= 80 || record.verdict === 'CRITICAL') tier = 'critical';
    else if (score >= 55 || record.isThreat) tier = 'danger';
    else if (score >= 30 || record.verdict === 'SUSPICIOUS') tier = 'warn';

    const filled = Math.round((score / 100) * 10);
    const barCells = GLYPHS.block.repeat(filled) + '-'.repeat(10 - filled);
    const riskBar = $('riskTextBar');
    if (riskBar) {
      riskBar.className = `risk-text-bar ${tier}`;
      riskBar.textContent = `RISK [${barCells}] ${score}%  ${record.verdict}`;
    }

    const actionLabels = {
      url: 'Analyzing URL',
      sms: 'Analyzing SMS',
      email: 'Analyzing Email',
      lookalike: 'Analyzing Domain / Brand',
    };
    const bulletEl = $('transcriptBulletGlyph');
    if (bulletEl) bulletEl.textContent = GLYPHS.bullet;
    const actEl = $('reportActionLabel');
    if (actEl) actEl.textContent = actionLabels[record.type] || 'Analyzing artifact';

    $('reportScoreNum').textContent = String(score);
    const badge = $('reportVerdictBadge');
    badge.className = `verdict-badge ${tier}`;
    badge.textContent = record.verdict;

    $('reportTypeTag').textContent = `┌─ ${record.type.toUpperCase()} TRANSCRIPT ──────┐`;
    $('reportTimingTag').textContent = `${record.elapsedMs} ms`;
    $('reportHeadline').textContent = record.headline;
    $('reportTargetText').textContent = record.target;

    // Lookalike callout
    const lookalikeEl = $('lookalikeCallout');
    if (record.lookalike?.is_lookalike) {
      lookalikeEl.hidden = false;
      $('lookalikeCalloutTitle').textContent = `[!] Impersonating ${record.lookalike.matched_brand} (${record.lookalike.technique})`;
      $('lookalikeCalloutBody').textContent = `${record.lookalike.reason}. Official domain: ${record.lookalike.official_domain}`;
    } else {
      lookalikeEl.hidden = true;
    }

    // Feedback visibility (only for URL scans)
    $('feedbackGroup').hidden = record.type !== 'url';

    // Explainable AI section
    const xaiSec = $('xaiSection');
    if (record.explain && (record.explain.toward_phishing?.length || record.explain.toward_legitimate?.length)) {
      xaiSec.hidden = false;
      const probaPct = Math.round((record.explain.phishing_probability || 0) * 100);
      $('xaiCaption').textContent = `ML Probability: ${probaPct}% · Threshold: ${Math.round((record.explain.decision_threshold || 0.5) * 100)}%`;

      renderXaiBars($('xaiPhishingBars'), record.explain.toward_phishing || [], 'risk');
      renderXaiBars($('xaiLegitBars'), record.explain.toward_legitimate || [], 'safe');

      const lexStrip = $('xaiLexicalStrip');
      lexStrip.replaceChildren();
      const lexical = record.explain.lexical || {};
      for (const [k, v] of Object.entries(lexical)) {
        lexStrip.appendChild(el('span', { className: 'lex-chip', textContent: `${k}: ${v}` }));
      }
    } else {
      xaiSec.hidden = true;
    }

    // Detection signals / reasons with explicit prefix + colour
    const reasonsSec = $('reasonsSection');
    const findingsList = $('findingsList');
    findingsList.replaceChildren();
    if (record.reasons?.length) {
      reasonsSec.hidden = false;
      for (const r of record.reasons) {
        const sig = classifySignal(r, record);
        findingsList.appendChild(
          el('li', { className: `signal-line ${sig.cls}` }, [
            el('span', { className: 'signal-prefix', textContent: sig.prefix }),
            el('span', { textContent: r }),
          ])
        );
      }
    } else {
      reasonsSec.hidden = true;
    }

    // Sub-items (extracted SMS links or Lookalike variants)
    const subSec = $('subItemsSection');
    const subList = $('subItemsList');
    subList.replaceChildren();
    if (record.subItems?.length) {
      subSec.hidden = false;
      $('subItemsHeading').textContent = record.type === 'sms' ? 'Extracted Links Analyzed' : 'Sample Lookalike Spoof Vectors';
      for (const item of record.subItems) {
        subList.appendChild(
          el('div', { className: 'subitem-card' }, [
            el('div', { className: 'subitem-title', textContent: item.title }),
            el('div', { className: 'subitem-meta', textContent: item.meta }),
          ])
        );
      }
    } else {
      subSec.hidden = true;
    }

    // 6-Layer Matrix
    const layersSec = $('layersSection');
    const layersGrid = $('layersGrid');
    layersGrid.replaceChildren();
    if (record.layers?.length) {
      layersSec.hidden = false;
      $('ensembleCaption').textContent = record.ensemble?.consensus ? `Consensus: ${record.ensemble.consensus}` : '';
      for (const layer of record.layers) {
        const flags = layer.flags?.length ? layer.flags : ['No issues flagged'];
        layersGrid.appendChild(
          el('div', { className: 'layer-card' }, [
            el('div', { className: 'layer-head' }, [
              el('span', { className: 'layer-name', textContent: layer.layer || 'Layer' }),
              el('span', { className: 'layer-score', textContent: `${Math.round(layer.risk_score || 0)}%` }),
            ]),
            el(
              'ul',
              { className: 'layer-flags' },
              flags.slice(0, 4).map((f) => el('li', { textContent: f }))
            ),
          ])
        );
      }
    } else {
      layersSec.hidden = true;
    }

    // Recommendations + 1930 banner
    const recSec = $('recommendationsSection');
    const recList = $('recommendationsList');
    recList.replaceChildren();
    if (record.recommendations?.length || record.isThreat) {
      recSec.hidden = false;
      for (const rec of record.recommendations || []) {
        recList.appendChild(el('li', { textContent: rec }));
      }
      $('helplineBanner').hidden = !record.isThreat;
    } else {
      recSec.hidden = true;
    }

    // Sync mascot mood
    if (tier === 'critical' || tier === 'danger') {
      setMascotMood('danger', `Alert · Caught ${record.verdict} threat (${score}%)`);
    } else if (tier === 'warn') {
      setMascotMood('warn', `Caution · ${score}% risk detected`);
    } else {
      setMascotMood('safe', `All clear · ${record.verdict} (${score}%)`);
    }
  }

  function renderXaiBars(container, items, variant) {
    container.replaceChildren();
    if (!items.length) {
      container.appendChild(el('div', { className: 'history-empty', textContent: 'No dominant signals in this direction.' }));
      return;
    }
    const maxAbs = Math.max(...items.map((i) => Math.abs(Number(i.contribution) || 0)), 0.01);
    for (const item of items.slice(0, 6)) {
      const val = Number(item.contribution) || 0;
      const pct = Math.max(8, Math.round((Math.abs(val) / maxAbs) * 100));
      const sign = val >= 0 ? '+' : '';
      container.appendChild(
        el('div', { className: 'xai-row' }, [
          el('div', { className: 'xai-label-wrap' }, [
            el('span', { className: 'xai-feat-name', textContent: item.feature, title: item.feature }),
            el('div', { className: 'xai-bar-track' }, [
              el('div', { className: `xai-bar-fill ${variant}`, style: { width: `${pct}%` } }),
            ]),
          ]),
          el('span', { className: 'xai-weight', textContent: `${sign}${val.toFixed(2)}` }),
        ])
      );
    }
  }

  // History & Telemetry
  function addToHistory(record) {
    state.history.unshift(record);
    state.history = state.history.slice(0, 30);
    saveJson(STORAGE_KEYS.history, state.history);
    renderHistory();
    renderTelemetry();
  }

  function renderTelemetry() {
    const total = state.history.length;
    const threats = state.history.filter((r) => r.isThreat).length;
    const lookalikes = state.history.filter((r) => r.lookalike?.is_lookalike).length;
    $('kpiTotalScans').textContent = String(total);
    $('kpiThreatsCaught').textContent = String(threats);
    $('kpiLookalikes').textContent = String(lookalikes);
  }

  function renderHistory() {
    const list = $('historyList');
    list.replaceChildren();

    const filtered = state.history.filter((item) => {
      if (state.historyFilter === 'threats') return item.isThreat;
      if (state.historyFilter === 'safe') return !item.isThreat;
      return true;
    });

    if (!filtered.length) {
      list.appendChild(el('div', { className: 'history-empty', textContent: 'No matching scans in history.' }));
      return;
    }

    for (const item of filtered) {
      const tier = item.isThreat ? 'danger' : 'safe';
      const scoreBadge = el('span', {
        className: `history-item-score verdict-badge ${tier}`,
        textContent: `${item.riskScore}%`,
      });
      const row = el('button', { type: 'button', className: 'history-item' }, [
        el('div', { className: 'history-item-main' }, [
          el('div', { className: 'history-item-target', textContent: item.target }),
          el('div', {
            className: 'history-item-meta',
            textContent: `${item.type.toUpperCase()} · ${item.verdict} · ${new Date(item.timestamp).toLocaleTimeString()}`,
          }),
        ]),
        scoreBadge,
      ]);
      row.addEventListener('click', () => {
        renderReport(item);
        showToast('Loaded saved report');
      });
      list.appendChild(row);
    }
  }

  // Report Markdown Generators
  function buildMarkdownReport(record) {
    const lines = [
      `# PhishingHunter Security Report`,
      ``,
      `- **Scan Type:** ${record.type.toUpperCase()}`,
      `- **Target:** \`${record.target}\``,
      `- **Verdict:** **${record.verdict}** (${record.riskScore}% Risk)`,
      `- **Summary:** ${record.headline}`,
      `- **Timestamp:** ${record.timestamp}`,
      ``,
    ];
    if (record.lookalike?.is_lookalike) {
      lines.push(`## Lookalike Domain Alert`);
      lines.push(`- **Impersonated Brand:** ${record.lookalike.matched_brand}`);
      lines.push(`- **Official Domain:** ${record.lookalike.official_domain}`);
      lines.push(`- **Technique:** ${record.lookalike.technique}`);
      lines.push(``);
    }
    if (record.reasons?.length) {
      lines.push(`## Detection Signals`);
      record.reasons.forEach((r) => lines.push(`- ${r}`));
      lines.push(``);
    }
    if (record.explain?.toward_phishing?.length) {
      lines.push(`## Explainable AI — Risk Signals`);
      record.explain.toward_phishing.forEach((f) => lines.push(`- \`${f.feature}\`: +${f.contribution}`));
      lines.push(``);
    }
    if (record.recommendations?.length) {
      lines.push(`## Recommended Actions`);
      record.recommendations.forEach((r) => lines.push(`- ${r}`));
    }
    return lines.join('\n');
  }

  function buildSessionMarkdown() {
    const lines = [
      `# PhishingHunter Session Audit (${new Date().toISOString()})`,
      ``,
      `- Total Inspections: ${state.history.length}`,
      `- Threats Detected: ${state.history.filter((r) => r.isThreat).length}`,
      `- Lookalikes Flagged: ${state.history.filter((r) => r.lookalike?.is_lookalike).length}`,
      ``,
      `## Scan Ledger`,
    ];
    for (const item of state.history) {
      lines.push(`- [${item.verdict} · ${item.riskScore}%] (${item.type.toUpperCase()}) \`${item.target}\` — ${item.headline}`);
    }
    return lines.join('\n');
  }

  function downloadTextFile(filename, content) {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function copyText(content, successMsg) {
    try {
      await navigator.clipboard.writeText(content);
      showToast(successMsg);
    } catch {
      showToast('Clipboard blocked — use Download .md instead');
    }
  }

  // Main Form Submit
  async function handleFormSubmit(e) {
    e.preventDefault();
    const errBanner = $('formErrorBanner');
    errBanner.hidden = true;

    const submitBtn = $('analyzeSubmitBtn');
    submitBtn.disabled = true;
    $('emptyState').hidden = true;
    $('reportContainer').hidden = true;
    $('scanSkeleton').hidden = false;
    startSpinner();
    setMascotMood('scanning', 'Scanning artifact across ML & rule layers…');

    try {
      let record;
      if (state.mode === 'url') {
        record = await executeUrlScan($('urlInput').value);
      } else if (state.mode === 'sms') {
        record = await executeSmsScan($('smsInput').value);
      } else if (state.mode === 'email') {
        record = await executeEmailScan(
          $('emailSenderInput').value,
          $('emailSubjectInput').value,
          $('emailBodyInput').value
        );
      } else {
        record = await executeLookalikeScan($('lookalikeInput').value);
      }

      addToHistory(record);
      renderReport(record);
    } catch (err) {
      stopSpinner();
      $('scanSkeleton').hidden = true;
      if (!state.activeReport) $('emptyState').hidden = false;
      else $('reportContainer').hidden = false;
      errBanner.textContent = err.message || 'Analysis failed.';
      errBanner.hidden = false;
      setMascotMood('warn', 'Ready · Encountered a check error');
    } finally {
      submitBtn.disabled = false;
    }
  }

  // Pop-up Assistant Character Logic
  function toggleAssistant(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !state.assistantOpen;
    state.assistantOpen = next;
    const drawer = $('assistantDrawer');
    const fab = $('mascotFab');
    drawer.classList.toggle('open', next);
    drawer.setAttribute('aria-hidden', next ? 'false' : 'true');
    fab.setAttribute('aria-expanded', next ? 'true' : 'false');
    if (next) {
      $('assistantNudge').hidden = true;
      localStorage.setItem(STORAGE_KEYS.nudgeDismissed, '1');
      setTimeout(() => $('assistantInput').focus(), 140);
    }
  }

  function appendChatMessage(role, text, options = {}) {
    const list = $('assistantMessages');
    const marker = role === 'user' ? '>' : GLYPHS.bullet;
    const rowChildren = [
      el('div', { className: 'msg-line' }, [
        el('span', { className: 'msg-marker', textContent: marker }),
        el('span', { className: 'msg-text', textContent: text }),
      ]),
    ];

    if (options.cardLines?.length) {
      rowChildren.push(
        el(
          'div',
          { className: 'msg-report-card' },
          options.cardLines.map((line) =>
            el('div', { className: 'msg-branch-line' }, [
              el('span', { className: 'msg-branch-glyph', textContent: GLYPHS.branch }),
              el('span', { textContent: String(line) }),
            ])
          )
        )
      );
    }

    if (options.actions?.length) {
      const bar = el('div', { className: 'msg-actions' });
      for (const act of options.actions) {
        const btn = el('button', { type: 'button', className: 'msg-action-btn', textContent: `[ ${act.label} ]` });
        btn.addEventListener('click', act.onClick);
        bar.appendChild(btn);
      }
      rowChildren.push(bar);
    }

    const row = el('div', { className: `msg-row ${role}` }, rowChildren);
    list.appendChild(row);
    list.scrollTop = list.scrollHeight;
  }

  function seedWelcomeMessage() {
    $('assistantMessages').replaceChildren();
    appendChatMessage(
      'bot',
      'Hi! I am Kitsune Guard. Ask me to test a suspicious link, scan an SMS, inspect brand lookalikes, explain why a URL scored high, or generate a full security report.',
      {
        cardLines: [
          'Examples: "test https://sbi-kyc-update.invalid"',
          '"sms URGENT: Your UPI is blocked"',
          '"lookalike paytm-refund.tk" or "get report"',
        ],
      }
    );
  }

  async function handleAssistantCommand(rawInput) {
    const input = (rawInput || '').trim();
    if (!input) return;

    appendChatMessage('user', input);
    const lower = input.toLowerCase();
    setMascotMood('scanning', 'Kitsune is checking…');

    try {
      // 1. Report request
      if (/^(get |show |give me )?(the )?(full )?(report|summary|brief)/i.test(lower)) {
        const target = state.activeReport || state.history[0];
        if (!target) {
          setMascotMood('idle', 'Ready · Waiting for first scan');
          appendChatMessage('bot', 'No scans have been run yet. Paste a URL or SMS here (or click a preset in the panel) and I will compile your report.');
          return;
        }
        const md = buildMarkdownReport(target);
        setMascotMood(target.isThreat ? 'danger' : 'safe', 'Report ready');
        appendChatMessage('bot', `Here is the live security report for ${target.target}:`, {
          cardLines: [
            `Verdict: ${target.verdict} (${target.riskScore}% Risk)`,
            `Summary: ${target.headline}`,
            ...(target.reasons || []).slice(0, 3).map((r) => `• ${r}`),
          ],
          actions: [
            { label: 'Copy .md Report', onClick: () => copyText(md, 'Report copied') },
            { label: 'Download .md', onClick: () => downloadTextFile(`phishinghunter-report-${Date.now()}.md`, md) },
            { label: 'View in Panel', onClick: () => renderReport(target) },
          ],
        });
        return;
      }

      // 2. Explain active URL risk
      if (/^(explain|why|xai)/i.test(lower)) {
        const target = state.activeReport || state.history.find((h) => h.type === 'url');
        if (!target) {
          setMascotMood('idle');
          appendChatMessage('bot', 'Run a URL scan first or send "test https://example.invalid" so I can explain the exact ML feature weights.');
          return;
        }
        let exp = target.explain;
        if (!exp && target.type === 'url') {
          exp = await apiFetch(`/explain_url?url=${encodeURIComponent(target.target)}`);
        }
        if (exp) {
          const riskTop = (exp.toward_phishing || []).slice(0, 4).map((f) => `+${f.contribution} ${f.feature}`);
          const safeTop = (exp.toward_legitimate || []).slice(0, 3).map((f) => `${f.contribution} ${f.feature}`);
          setMascotMood(target.isThreat ? 'danger' : 'safe', 'Explanation ready');
          appendChatMessage('bot', `Exact ML explanation for ${target.target}:`, {
            cardLines: [
              `ML Phishing Probability: ${Math.round((exp.phishing_probability || 0) * 100)}%`,
              ...(riskTop.length ? [`Risk drivers: ${riskTop.join(', ')}`] : []),
              ...(safeTop.length ? [`Safe signals: ${safeTop.join(', ')}`] : []),
            ],
          });
        } else {
          setMascotMood(target.isThreat ? 'danger' : 'safe', 'Signals summarized');
          appendChatMessage('bot', `Signals behind the ${target.verdict} (${target.riskScore}%) verdict:`, {
            cardLines: (target.reasons || ['No flags recorded.']).slice(0, 5),
          });
        }
        return;
      }

      // 3. System health & model check
      if (/^(health|status|system|models)/i.test(lower)) {
        const [h, m] = await Promise.all([apiFetch('/health'), apiFetch('/model_info').catch(() => null)]);
        setMascotMood('safe', 'All engines healthy');
        const lines = [
          `Status: ${h.status} (${h.layers_count} detection layers)`,
          `scikit-learn: ${h.dependencies?.sklearn || 'unknown'} · Flask: ${h.dependencies?.flask || 'unknown'}`,
        ];
        if (m?.accuracy) lines.push(`URL Model Accuracy: ${(m.accuracy * 100).toFixed(1)}%`);
        appendChatMessage('bot', 'Backend diagnostics are online:', { cardLines: lines });
        return;
      }

      // 4. Scam response / help
      if (/^(1930|scam|help|commands|\?)/i.test(lower)) {
        setMascotMood('idle', 'Ready to help');
        appendChatMessage('bot', 'Here is what you can tell me anytime:', {
          cardLines: [
            '• "test <url>" — Full multi-layer + XAI + lookalike link check',
            '• "sms <message>" — Scan SMS + fused links + Indian scam rules',
            '• "lookalike <domain or brand>" — Check typosquats & homoglyphs',
            '• "get report" / "explain" — Summarize findings & download .md',
            '• India Fraud Helpline: Call 1930 or visit cybercrime.gov.in',
          ],
        });
        return;
      }

      // 5. Lookalike command
      if (/^lookalike\s+/i.test(lower)) {
        const domain = input.replace(/^lookalike\s+/i, '').trim();
        const record = await executeLookalikeScan(domain);
        addToHistory(record);
        renderReport(record);
        setMode('lookalike');
        $('lookalikeInput').value = domain;
        appendChatMessage('bot', `${record.headline} (${record.verdict})`, {
          cardLines: record.reasons.slice(0, 3),
        });
        return;
      }

      // 6. Explicit SMS command or multi-word non-URL message
      const explicitSms = /^sms[:\s]+/i.test(lower) || /^check sms[:\s]+/i.test(lower);
      const urlMatch = input.match(/https?:\/\/[^\s]+/i);
      const bareDomainMatch = !input.includes(' ') && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(input.replace(/^(test|check|scan)\s+/i, '').trim());

      if (explicitSms || (!urlMatch && !bareDomainMatch && input.split(/\s+/).length >= 4 && !/^(test|check|scan)\s+/i.test(lower))) {
        const smsText = input.replace(/^(check\s+)?sms[:\s]+/i, '').trim();
        const record = await executeSmsScan(smsText);
        addToHistory(record);
        renderReport(record);
        setMode('sms');
        $('smsInput').value = smsText;
        appendChatMessage('bot', `SMS Verdict: ${record.verdict} (${record.riskScore}% risk).`, {
          cardLines: [
            record.headline,
            ...(record.reasons || []).slice(0, 3),
            ...(record.subItems?.length ? [`Analyzed ${record.subItems.length} embedded link(s) inside the panel.`] : []),
          ],
          actions: [
            { label: 'Download .md Report', onClick: () => downloadTextFile(`sms-report-${Date.now()}.md`, buildMarkdownReport(record)) },
          ],
        });
        return;
      }

      // 7. URL test command or bare domain/URL
      const urlCandidate = urlMatch ? urlMatch[0] : input.replace(/^(test|check|scan|verify)\s+/i, '').trim();
      const record = await executeUrlScan(urlCandidate);
      addToHistory(record);
      renderReport(record);
      setMode('url');
      $('urlInput').value = record.target;

      appendChatMessage('bot', `Link check complete: ${record.verdict} (${record.riskScore}% risk). Synced full XAI breakdown to the main panel.`, {
        cardLines: [
          record.headline,
          ...(record.lookalike?.is_lookalike ? [`Lookalike: ${record.lookalike.reason}`] : []),
          ...(record.reasons || []).slice(0, 2),
        ],
        actions: [
          { label: 'Explain Risk', onClick: () => handleAssistantCommand('explain') },
          { label: 'Download .md Report', onClick: () => downloadTextFile(`url-report-${Date.now()}.md`, buildMarkdownReport(record)) },
        ],
      });
    } catch (err) {
      setMascotMood('warn', 'Could not complete check');
      appendChatMessage('bot', `I hit a snag: ${err.message}. Check that api_server.py is running (or set your API key at the top).`);
    }
  }

  // User Feedback submission
  async function submitFeedback(userResponse) {
    const r = state.activeReport;
    if (!r || r.type !== 'url') return;
    try {
      await apiFetch('/feedback', {
        method: 'POST',
        body: JSON.stringify({
          url: r.target,
          user_response: userResponse,
          timestamp: Date.now() / 1000,
          analysis_data: r.rawCheck || {},
        }),
      });
      showToast(`Feedback recorded (${userResponse})`);
    } catch (err) {
      showToast(err.message);
    }
  }

  // Wire Event Listeners
  function init() {
    detectGlyphSupport();
    initTheme();
    updateApiKeyStatus();
    setMascotMood('idle', 'Ready · Listening for links, SMS & reports');
    seedWelcomeMessage();
    renderPresets('url');
    renderTelemetry();
    renderHistory();
    refreshHealth();

    if (localStorage.getItem(STORAGE_KEYS.nudgeDismissed) === '1') {
      $('assistantNudge').hidden = true;
    }

    // Load saved API key into input
    const savedKey = localStorage.getItem(STORAGE_KEYS.apiKey) || '';
    if (savedKey) $('apiKeyInput').value = savedKey;

    $('apiKeyToggleBtn').addEventListener('click', () => {
      const drawer = $('apiKeyDrawer');
      drawer.hidden = !drawer.hidden;
      $('apiKeyToggleBtn').setAttribute('aria-expanded', String(!drawer.hidden));
    });

    $('saveApiKeyBtn').addEventListener('click', () => {
      localStorage.setItem(STORAGE_KEYS.apiKey, $('apiKeyInput').value.trim());
      $('apiKeyDrawer').hidden = true;
      $('apiKeyToggleBtn').setAttribute('aria-expanded', 'false');
      updateApiKeyStatus();
      showToast('API key saved');
      refreshHealth();
    });

    $('clearApiKeyBtn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.apiKey);
      $('apiKeyInput').value = '';
      updateApiKeyStatus();
      showToast('API key cleared');
    });

    // Mode tabs
    document.querySelectorAll('.mode-pill').forEach((btn) => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });

    // Form submit
    $('scanForm').addEventListener('submit', handleFormSubmit);

    // Report toolbar actions
    $('askMascotExplainBtn').addEventListener('click', () => {
      toggleAssistant(true);
      handleAssistantCommand('explain');
    });
    $('copyReportBtn').addEventListener('click', () => {
      if (state.activeReport) copyText(buildMarkdownReport(state.activeReport), 'Markdown report copied');
    });
    $('downloadReportBtn').addEventListener('click', () => {
      if (state.activeReport) {
        downloadTextFile(`phishinghunter-${state.activeReport.type}-${Date.now()}.md`, buildMarkdownReport(state.activeReport));
      }
    });
    $('feedbackSafeBtn').addEventListener('click', () => submitFeedback('safe'));
    $('feedbackPhishBtn').addEventListener('click', () => submitFeedback('dangerous'));

    // History filters & actions
    document.querySelectorAll('.filter-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.historyFilter = btn.dataset.filter;
        document.querySelectorAll('.filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
        renderHistory();
      });
    });

    $('clearHistoryBtn').addEventListener('click', () => {
      state.history = [];
      saveJson(STORAGE_KEYS.history, []);
      renderHistory();
      renderTelemetry();
      showToast('History cleared');
    });

    $('exportSessionBtn').addEventListener('click', () => {
      if (!state.history.length) {
        showToast('Run at least one scan before exporting');
        return;
      }
      downloadTextFile(`phishinghunter-session-${Date.now()}.md`, buildSessionMarkdown());
    });

    // Assistant pop-up events
    $('mascotFab').addEventListener('click', () => toggleAssistant());
    $('headerSummonBtn').addEventListener('click', () => toggleAssistant(true));
    $('closeAssistantBtn').addEventListener('click', () => toggleAssistant(false));
    $('dismissNudgeBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      $('assistantNudge').hidden = true;
      localStorage.setItem(STORAGE_KEYS.nudgeDismissed, '1');
    });
    $('clearChatBtn').addEventListener('click', seedWelcomeMessage);

    document.querySelectorAll('.cmd-chip').forEach((chip) => {
      chip.addEventListener('click', () => handleAssistantCommand(chip.dataset.cmd));
    });

    $('assistantForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = $('assistantInput').value;
      $('assistantInput').value = '';
      handleAssistantCommand(val);
    });

    const toggleShortcuts = (forceState) => {
      const sc = $('shortcutsDrawer');
      if (!sc) return;
      sc.hidden = typeof forceState === 'boolean' ? !forceState : !sc.hidden;
    };
    $('footerShortcutsBtn')?.addEventListener('click', () => toggleShortcuts());
    $('closeShortcutsBtn')?.addEventListener('click', () => toggleShortcuts(false));

    // Keyboard shortcuts: Ctrl+Shift+H Kitsune, Alt+T theme, Ctrl+Enter analyze, ? shortcuts, Esc close
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName || '').toUpperCase();
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(e.target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        toggleAssistant();
      } else if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        $('themeToggleBtn').click();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && inInput) {
        e.preventDefault();
        $('scanForm').requestSubmit();
      } else if (e.key === '?' && !inInput) {
        e.preventDefault();
        toggleShortcuts();
      } else if (e.key === 'Escape') {
        if ($('shortcutsDrawer') && !$('shortcutsDrawer').hidden) {
          toggleShortcuts(false);
        } else if (state.assistantOpen) {
          toggleAssistant(false);
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
