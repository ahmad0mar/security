/* In-Page Kitsune Extension Preview for Web & Vercel Judges (zero Chrome install required) */
(() => {
  'use strict';

  const PREVIEW_HOST_ID = 'ph-kitsune-preview-host';
  let active = false;
  let hostEl = null;
  let inspectMode = false;
  let lastRec = null;
  let bubbleView = 'closed';

  function el(tag, props = {}, children = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'className') n.className = v;
      else if (k === 'textContent') n.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else n.setAttribute(k, String(v));
    }
    for (const c of Array.isArray(children) ? children : [children]) {
      if (c !== null && c !== undefined) {
        n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    }
    return n;
  }

  function apiHeaders(hasBody = false) {
    const h = {};
    const k = (localStorage.getItem('ph_workbench_api_key') || '').trim();
    if (k) h['X-API-Key'] = k;
    if (hasBody) h['Content-Type'] = 'application/json';
    return h;
  }

  async function apiGet(path) {
    const r = await fetch(path, { headers: apiHeaders(false) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
    return d;
  }

  async function apiPost(path, body) {
    const r = await fetch(path, { method: 'POST', headers: apiHeaders(true), body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
    return d;
  }

  function humanVerdict(verdict, isThreat, score) {
    const v = String(verdict || '').toUpperCase();
    if (v === 'CRITICAL' || score >= 80) return 'DANGEROUS';
    if (v === 'HIGH' || isThreat) return 'HIGH RISK';
    if (v === 'SUSPICIOUS' || v === 'MEDIUM' || score >= 35) return 'BE CAREFUL';
    if (v === 'SAFE' || v === 'LOW') return 'LOOKS SAFE';
    return v || 'CHECKED';
  }

  const LEX_MAP = {
    host_entropy: 'Random-looking site name',
    url_entropy: 'Random-looking web link',
    url_length: 'Long web link',
    host_length: 'Long site name',
    n_digits_ratio: 'Many numbers in link',
    has_port: 'Unusual port number',
    num_dots: 'Extra dots in link',
    n_dots: 'Extra dots in link',
    is_ip: 'Uses raw IP numbers',
    has_https: 'Has HTTPS lock',
    suspicious_tld: 'Unusual web ending',
  };

  function humanFeature(raw) {
    const s = String(raw || '');
    const i = s.indexOf(':');
    if (i === -1) return s.replace(/_/g, ' ');
    const kind = s.slice(0, i);
    const name = s.slice(i + 1);
    if (kind === 'lex') return LEX_MAP[name] || name.replace(/^n_/, 'Number of ').replace(/_/g, ' ');
    if (kind === 'word') return `Contains "${name}"`;
    return `Pattern "${name}"`;
  }

  const LAYER_MAP = {
    'Basic Validation': 'Web Address Format',
    'Feature Analysis': 'Words & Length',
    'Content Analysis': 'Page Text & Links',
    'ML Classification': 'AI Scam Detector',
    'Live Website Verification': 'Live Website Check',
    'Lookalike Detection': 'Fake Brand Check',
  };

  function ensurePreviewDom() {
    if (hostEl) return hostEl;
    hostEl = document.createElement('div');
    hostEl.id = PREVIEW_HOST_ID;
    const shadow = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        position: fixed; right: 18px; bottom: 42px; z-index: 95;
        font-family: ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace;
        --bg: #1A1918; --surface: #22201E; --border: #3D3832; --border-strong: #6B645A;
        --text: #F2EFE9; --muted: #8C857B; --accent: #D97757; --accent-contrast: #1A1918;
        --safe: #4ADE80; --safe-bg: rgba(74,222,128,0.12);
        --warn: #FBBF24; --warn-bg: rgba(251,191,36,0.12);
        --danger: #F87171; --danger-bg: rgba(248,113,113,0.12);
      }
      :host([data-theme="light"]) {
        --bg: #FAF9F5; --surface: #FFFFFF; --border: #C2BCB0; --border-strong: #6E6A61;
        --text: #1A1917; --muted: #6A665E; --accent: #B5542F; --accent-contrast: #FFFFFF;
        --safe: #156A3E; --safe-bg: #ECFDF3; --warn: #9A4809; --warn-bg: #FFFBEB;
        --danger: #B91C1C; --danger-bg: #FEF2F2;
      }
      * { box-sizing: border-box; border-radius: 4px; }
      [hidden] { display: none !important; }
      .wrap { position: relative; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
      .bubble {
        width: 268px; background: var(--bg); border: 1px solid var(--border-strong);
        color: var(--text); font-size: 12px;
      }
      .bubble.deep { width: 336px; }
      .head {
        padding: 6px 8px; background: var(--surface); border-bottom: 1px solid var(--border-strong);
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
      }
      .title { font-weight: 700; color: var(--accent); font-size: 12px; }
      .sub { font-size: 11px; color: var(--muted); }
      .body { padding: 8px; max-height: 215px; overflow-y: auto; }
      .bubble.deep .body { max-height: 300px; }
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
      .mbtn, .sbtn, .ibtn {
        font-family: inherit; font-weight: 600; cursor: pointer;
        border: 1px solid var(--border); background: var(--surface); color: var(--text);
      }
      .mbtn { font-size: 11px; min-height: 28px; padding: 4px 6px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .mbtn.accent, .sbtn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast); }
      .sbtn { font-size: 11.5px; min-height: 26px; padding: 2px 8px; }
      .ibtn { font-size: 11.5px; min-width: 22px; height: 22px; padding: 0 5px; color: var(--muted); }
      .mbtn:hover, .sbtn:hover, .ibtn:hover { border-color: var(--accent); }
      .row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
      .badge { display: inline-block; padding: 2px 6px; border: 1px solid currentColor; font-weight: 700; font-size: 11.5px; margin-bottom: 5px; }
      .safe { color: var(--safe); background: var(--safe-bg); }
      .warning { color: var(--warn); background: var(--warn-bg); }
      .danger { color: var(--danger); background: var(--danger-bg); }
      .target { font-size: 11px; color: var(--muted); background: var(--surface); border: 1px solid var(--border); padding: 4px 6px; word-break: break-all; margin-bottom: 5px; }
      .xblock { border: 1px solid var(--border); background: var(--surface); padding: 6px; margin-bottom: 5px; }
      .xitem { display: flex; justify-content: space-between; font-size: 11.5px; padding: 2px 0; }
      .deep-h { font-weight: 700; color: var(--accent); margin: 6px 0 3px; font-size: 11.5px; }
      .deep-p { font-size: 11.5px; line-height: 1.45; margin: 0 0 4px; }
      .deep-ul { margin: 0 0 4px 14px; padding: 0; font-size: 11.5px; line-height: 1.45; }
      .fox-btn {
        border: none; background: transparent; padding: 0; cursor: pointer;
        width: 48px; height: 48px; display: grid; place-items: center;
      }
      .fox-btn img { width: 48px; height: 48px; image-rendering: pixelated; image-rendering: crisp-edges; }
      .head-note {
        display: inline-flex; align-items: center; gap: 6px; max-width: 220px;
        white-space: nowrap; border-radius: 999px; padding: 3px 6px 3px 9px;
        background: var(--bg); border: 1px solid var(--border-strong);
        font-size: 11.5px; font-weight: 700; color: var(--text);
      }
      .head-note[data-tone="scanning"] { border-color: var(--accent); color: var(--text); }
      .head-note[data-tone="safe"] { border-color: var(--safe); color: var(--safe); }
      .head-note[data-tone="warning"] { border-color: var(--warn); color: var(--warn); }
      .head-note[data-tone="danger"] { border-color: var(--danger); color: var(--danger); }
      .head-note-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
      .head-note-open { border: none; background: transparent; color: inherit; font: inherit; padding: 0; cursor: pointer; }
      .head-note-open:hover { text-decoration: underline; }
      .head-note-close { border: none; background: transparent; color: var(--muted); font: inherit; cursor: pointer; padding: 0 2px; line-height: 1; }
    `;

    const bubble = el('div', { className: 'bubble', hidden: 'true' });
    const headNoteDot = el('span', { className: 'head-note-dot' });
    const headNoteOpen = el('button', { type: 'button', className: 'head-note-open', textContent: '' });
    const headNoteClose = el('button', { type: 'button', className: 'head-note-close', textContent: '×', title: 'Dismiss' });
    const headNoteEl = el('div', { className: 'head-note', hidden: 'true' }, [headNoteDot, headNoteOpen, headNoteClose]);
    const foxImg = el('img', { src: '/ui/sprites/idle.png', width: '48', height: '48', alt: 'Kitsune fox' });
    const foxBtn = el('button', { type: 'button', className: 'fox-btn', title: 'Click Kitsune Guard Extension Preview' }, [foxImg]);

    const wrap = el('div', { className: 'wrap' }, [bubble, headNoteEl, foxBtn]);
    shadow.appendChild(style);
    shadow.appendChild(wrap);
    document.body.appendChild(hostEl);

    function syncTheme() {
      const t = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      hostEl.setAttribute('data-theme', t);
    }
    syncTheme();
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    function setPose(pose) {
      foxImg.src = `/ui/sprites/${pose}.png`;
    }

    let noteState = null;

    function syncNote() {
      if (!noteState || bubbleView !== 'closed') {
        headNoteEl.hidden = true;
        return;
      }
      headNoteEl.setAttribute('data-tone', noteState.tone || 'safe');
      headNoteOpen.textContent = noteState.text;
      headNoteClose.hidden = noteState.tone === 'scanning';
      headNoteEl.hidden = false;
    }

    function setNote(text, tone) {
      noteState = text ? { text, tone } : null;
      syncNote();
    }

    function openCard(viewName, title, sub, bodyNodes) {
      bubbleView = viewName;
      bubble.hidden = false;
      headNoteEl.hidden = true;
      bubble.classList.toggle('deep', viewName === 'deep');
      const closeBtn = el('button', { type: 'button', className: 'ibtn', textContent: '×', title: 'Close' });
      closeBtn.addEventListener('click', () => {
        bubble.hidden = true;
        bubbleView = 'closed';
        syncNote();
      });
      bubble.replaceChildren(
        el('div', { className: 'head' }, [
          el('div', {}, [el('div', { className: 'title', textContent: title }), el('div', { className: 'sub', textContent: sub })]),
          closeBtn,
        ]),
        el('div', { className: 'body' }, bodyNodes)
      );
    }

    function renderMenu() {
      openCard('menu', 'Kitsune Guard', 'Extension Preview', [
        el('div', { className: 'grid' }, [
          (() => { const b = el('button', { type: 'button', className: 'mbtn accent', textContent: 'Check site' }); b.onclick = () => checkUrl(window.location.href); return b; })(),
          (() => { const b = el('button', { type: 'button', className: 'mbtn', textContent: inspectMode ? 'Stop pick' : 'Pick link (Shift+0)' }); b.onclick = () => toggleInspect(!inspectMode); return b; })(),
          (() => { const b = el('button', { type: 'button', className: 'mbtn', textContent: 'Test fake link' }); b.onclick = () => checkUrl('http://sbi-kyc-update.invalid/login'); return b; })(),
          (() => { const b = el('button', { type: 'button', className: 'mbtn', textContent: 'Test safe link' }); b.onclick = () => checkUrl('https://www.hdfcbank.com/'); return b; })(),
          (() => { const b = el('button', { type: 'button', className: 'mbtn', textContent: 'Last result' }); b.onclick = () => lastRec ? renderVerdict(lastRec) : checkUrl('http://sbi-kyc-update.invalid/login'); return b; })(),
          (() => { const b = el('button', { type: 'button', className: 'mbtn', textContent: 'Detailed Reason' }); b.onclick = () => openDeep(lastRec || { target: 'http://sbi-kyc-update.invalid/login', kind: 'url', isInit: true }); return b; })(),
        ]),
      ]);
    }

    function renderVerdict(rec) {
      lastRec = rec;
      const cls = rec.isThreat ? 'danger' : rec.score >= 30 ? 'warning' : 'safe';
      setPose(rec.isThreat ? 'shocked' : rec.score >= 30 ? 'worried' : 'happy');
      const whyBtn = el('button', { type: 'button', className: 'sbtn primary', textContent: 'Why?' });
      whyBtn.onclick = () => openQuickWhy(rec);
      const deepBtn = el('button', { type: 'button', className: 'sbtn', textContent: 'Detailed Reason' });
      deepBtn.onclick = () => openDeep(rec);
      const menuBtn = el('button', { type: 'button', className: 'sbtn', textContent: 'Menu' });
      menuBtn.onclick = renderMenu;

      openCard('verdict', 'Website Safety', 'Extension Preview', [
        el('div', { className: `badge ${cls}`, textContent: `${humanVerdict(rec.verdict, rec.isThreat, rec.score)} · ${rec.score}% risk` }),
        el('div', { className: 'target', textContent: rec.target }),
        el('ul', { className: 'deep-ul' }, rec.reasons.slice(0, 2).map((r) => el('li', { textContent: r }))),
        el('div', { className: 'row' }, [whyBtn, deepBtn, menuBtn]),
      ]);
    }

    async function ensureDetails(rec) {
      if (rec.explain && rec.detailed) return rec;
      setPose('typing1');
      openCard('thinking', 'Scanning…', 'Checking details', [el('div', { className: 'deep-p', textContent: `Scanning ${rec.target}…` })]);
      const [det, exp] = await Promise.all([
        apiPost('/analyze_detailed', { url: rec.target }).catch(() => null),
        apiGet(`/explain_url?url=${encodeURIComponent(rec.target)}`).catch(() => null),
      ]);
      rec.detailed = det;
      rec.explain = exp;
      if (det && det.final_result) {
        rec.score = Math.round(Number(det.final_result.risk_percentage ?? rec.score));
        rec.verdict = String(det.final_result.verdict || rec.verdict).toUpperCase();
        rec.isThreat = rec.score >= 50 || Boolean(det.lookalike?.is_lookalike);
      }
      if (det && det.lookalike?.is_lookalike) rec.lookalike = det.lookalike;
      setPose(rec.isThreat ? 'shocked' : rec.score >= 30 ? 'worried' : 'happy');
      return rec;
    }

    async function openQuickWhy(rec) {
      await ensureDetails(rec);
      const backBtn = el('button', { type: 'button', className: 'sbtn primary', textContent: 'Back' });
      backBtn.onclick = () => renderVerdict(rec);
      const deepBtn = el('button', { type: 'button', className: 'sbtn', textContent: 'Detailed Reason' });
      deepBtn.onclick = () => openDeep(rec);

      const riskList = ((rec.explain?.toward_phishing) || []).filter((f) => !String(f.feature).startsWith('char:')).slice(0, 3);
      const safeList = ((rec.explain?.toward_legitimate) || []).filter((f) => !String(f.feature).startsWith('char:')).slice(0, 1);

      openCard('why', 'Why This Score', 'Extension Preview', [
        el('div', { className: 'xblock' }, [
          el('div', { className: 'deep-h', style: { marginTop: '0' }, textContent: `${humanVerdict(rec.verdict, rec.isThreat, rec.score)} (${rec.score}% risk)` }),
          ...riskList.map((f) => el('div', { className: 'xitem' }, [el('span', { textContent: humanFeature(f.feature) }), el('span', { style: { color: 'var(--danger)' }, textContent: 'Risk' })])),
          ...safeList.map((f) => el('div', { className: 'xitem' }, [el('span', { textContent: humanFeature(f.feature) }), el('span', { style: { color: 'var(--safe)' }, textContent: 'Safe' })])),
        ]),
        el('div', { className: 'row' }, [backBtn, deepBtn]),
      ]);
    }

    async function openDeep(rec) {
      if (rec.isInit) {
        await checkUrl(rec.target, false);
        rec = lastRec;
      }
      await ensureDetails(rec);
      const backBtn = el('button', { type: 'button', className: 'sbtn primary', textContent: 'Summary' });
      backBtn.onclick = () => renderVerdict(rec);
      const whyBtn = el('button', { type: 'button', className: 'sbtn', textContent: 'Quick Why' });
      whyBtn.onclick = () => openQuickWhy(rec);

      const layers = rec.detailed?.layer_results || [];
      const riskList = ((rec.explain?.toward_phishing) || []).filter((f) => !String(f.feature).startsWith('char:')).slice(0, 4);
      const safeList = ((rec.explain?.toward_legitimate) || []).filter((f) => !String(f.feature).startsWith('char:')).slice(0, 3);

      openCard('deep', 'Detailed Reason', 'Full Breakdown', [
        el('div', { className: 'xblock' }, [
          el('div', { className: 'deep-h', style: { marginTop: '0' }, textContent: `${humanVerdict(rec.verdict, rec.isThreat, rec.score)} · ${rec.score}% risk` }),
          el('div', { className: 'deep-p', textContent: rec.isThreat ? 'Danger signs triggered. Avoid entering passwords, OTPs, or payment details.' : 'Looks safe. No high-risk phishing or fake-brand signals found.' }),
          el('div', { className: 'target', style: { marginBottom: '0' }, textContent: rec.target }),
        ]),
        ...(rec.lookalike ? [el('div', { className: 'deep-h', textContent: `Fake brand alert: ${rec.lookalike.matched_brand} (real: ${rec.lookalike.official_domain})` })] : []),
        el('div', { className: 'deep-h', textContent: 'Every Finding' }),
        el('ul', { className: 'deep-ul' }, rec.reasons.map((r) => el('li', { textContent: r }))),
        ...(riskList.length || safeList.length ? [
          el('div', { className: 'deep-h', textContent: 'AI Signals Explained' }),
          el('ul', { className: 'deep-ul' }, [
            ...riskList.map((f) => el('li', { textContent: `Risk: ${humanFeature(f.feature)}` })),
            ...safeList.map((f) => el('li', { textContent: `Safe: ${humanFeature(f.feature)}` })),
          ]),
        ] : []),
        ...(layers.length ? [
          el('div', { className: 'deep-h', textContent: `All ${layers.length} Safety Checks` }),
          el('ul', { className: 'deep-ul' }, layers.map((lr) => el('li', { textContent: `${LAYER_MAP[lr.layer] || lr.layer}: ${Math.round(lr.risk_score || 0)}% risk` }))),
        ] : []),
        el('div', { className: 'row' }, [backBtn, whyBtn]),
      ]);
    }

    async function checkUrl(url, renderCard = true) {
      setPose('typing1');
      setNote('Scanning site…', 'scanning');
      if (renderCard) {
        openCard('thinking', 'Scanning…', 'Checking link', [el('div', { className: 'deep-p', textContent: `Scanning ${url}…` })]);
      }
      try {
        const d = await apiGet(`/check_url?url=${encodeURIComponent(url)}`);
        const score = Math.round(Number(d.risk_score ?? d.risk_percentage ?? 0));
        const isThreat = d.safe === false || score >= 50 || Boolean(d.lookalike?.is_lookalike);
        const rec = {
          kind: 'url',
          target: url,
          score,
          verdict: String(d.verdict || (isThreat ? 'HIGH' : 'SAFE')).toUpperCase(),
          isThreat,
          lookalike: d.lookalike?.is_lookalike ? d.lookalike : null,
          reasons: [d.reason, ...(Array.isArray(d.reasons) ? d.reasons : [])].filter(Boolean),
        };
        if (!rec.reasons.length) rec.reasons = [isThreat ? 'Suspicious phishing indicators detected.' : 'No phishing indicators detected.'];
        lastRec = rec;
        const tone = isThreat ? (score >= 80 ? 'danger' : 'warning') : score >= 30 ? 'warning' : 'safe';
        const label = isThreat ? `Scam risk · ${score}%` : score >= 30 ? `Be careful · ${score}%` : `Safe · ${score}%`;
        setNote(label, tone);
        if (renderCard) renderVerdict(rec);
        else setPose(isThreat ? 'shocked' : score >= 30 ? 'worried' : 'happy');
      } catch (err) {
        setPose('dizzy');
        setNote("Can't connect", 'danger');
        if (renderCard) openCard('err', 'Connection Error', 'Extension Preview', [el('div', { className: 'deep-p', textContent: err.message })]);
      }
    }

    function toggleInspect(on) {
      inspectMode = Boolean(on);
      setPose(inspectMode ? 'alert' : 'idle');
      document.body.style.cursor = inspectMode ? 'crosshair' : '';
      if (inspectMode) {
        openCard('inspect', 'Link Checker (Shift+0)', 'Click a test link below', [
          el('div', { className: 'deep-p', textContent: 'Click any sandbox link inside the page to inspect it safely before it opens.' }),
        ]);
      } else {
        renderMenu();
      }
    }

    headNoteOpen.addEventListener('click', () => {
      if (lastRec) renderVerdict(lastRec);
      else renderMenu();
    });
    headNoteClose.addEventListener('click', (e) => {
      e.stopPropagation();
      setNote('', '');
    });

    foxBtn.addEventListener('click', () => {
      if (bubbleView === 'closed') {
        setPose('hop2');
        setTimeout(() => setPose(lastRec?.isThreat ? 'shocked' : 'idle'), 260);
        renderMenu();
      } else {
        bubble.hidden = true;
        bubbleView = 'closed';
        syncNote();
      }
    });

    document.addEventListener('click', (e) => {
      if (!active || !inspectMode) return;
      const a = e.target && e.target.closest ? e.target.closest('a[data-sandbox-url], a[href]') : null;
      if (!a || (hostEl && hostEl.contains(a))) return;
      const targetUrl = a.getAttribute('data-sandbox-url') || a.href;
      if (!/^https?:\/\//i.test(targetUrl)) return;
      e.preventDefault();
      e.stopPropagation();
      inspectMode = false;
      document.body.style.cursor = '';
      checkUrl(targetUrl);
    }, true);

    document.addEventListener('keydown', (e) => {
      if (!active) return;
      const tag = (e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Digit0' && e.shiftKey) {
        e.preventDefault();
        toggleInspect(!inspectMode);
      } else if (e.code === 'Digit9' && e.shiftKey) {
        e.preventDefault();
        checkUrl(window.location.href);
      } else if (e.key === 'Escape' && bubbleView !== 'closed') {
        bubble.hidden = true;
        bubbleView = 'closed';
        syncNote();
      }
    });

    hostEl.__openPreviewMenu = () => {
      bubble.hidden = true;
      bubbleView = 'closed';
      checkUrl(window.location.href, false);
    };
    return hostEl;
  }

  window.toggleKitsuneWebPreview = (forceState) => {
    // If real Chrome extension overlay is already mounted on this tab, toggle it instead
    const realExtHost = document.getElementById('ph-kitsune-guard-host');
    if (realExtHost) {
      window.dispatchEvent(new CustomEvent('ph-kitsune-toggle'));
      const sandbox = document.getElementById('extensionSandboxBox');
      if (sandbox) sandbox.hidden = typeof forceState === 'boolean' ? !forceState : !sandbox.hidden;
      return true;
    }

    active = typeof forceState === 'boolean' ? forceState : !active;
    const sandbox = document.getElementById('extensionSandboxBox');
    if (sandbox) sandbox.hidden = !active;

    if (active) {
      const node = ensurePreviewDom();
      node.hidden = false;
      node.__openPreviewMenu();
    } else if (hostEl) {
      inspectMode = false;
      document.body.style.cursor = '';
      hostEl.hidden = true;
    }
    return active;
  };
})();
