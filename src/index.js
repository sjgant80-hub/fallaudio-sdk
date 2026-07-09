// fallaudio SDK · sovereign single-file library · MIT · AI-Native Solutions
// Extracted from fallaudio/index.html · 69574 bytes of source logic
// Public-safe: no primes/glyphs/dyad references

/*!
 * Fall Kit · v1.0.0 · the shared cascade for every estate seed
 *
 * Inlineable JS module. Drop into any seed via <script> or copy-paste inline.
 * Preserves single-HTML sovereignty (no external deps until user opts in to T2 WebLLM).
 *
 * What it gives every seed:
 *  - AI tier picker: T0 (off · default) · T2 (WebLLM in-browser, 5 models 1B-70B) · T3 (BYOK Anthropic/OpenAI/Google)
 *  - Universal entry: FallKit.aiComplete(systemPrompt, userMsg, maxTokens) → string|null
 *  - AI chip UI in header
 *  - WebRTC P2P mesh (ported from canonical fallnet · fall-signal channel · Google STUN)
 *  - Help section partial: FallKit.helpSection()
 *  - Settings panel: FallKit.openSettings()
 *
 * Doctrine (per botler CLAUDE.md):
 *  - T0 fallback ALWAYS works · aiComplete returns null · caller MUST degrade gracefully
 *  - NEVER hide a feature behind AI · NEVER proxy API keys · NEVER log keys
 *  - WebLLM is lazy-loaded · model weights download ONLY on user opt-in
 *
 * Estate-first canonical references:
 *  - WebLLM pattern: Downloads/botler/index.html (T0/T2/T3 cascade)
 *  - WebRTC pattern: Downloads/fallnet/fallnet-shim.js (raw RTCPeerConnection)
 *  - Mesh channel:   'fall-signal'
 */
(function (root) {
  'use strict';
  const FALL_KIT_VERSION = '1.2.0';
  const KCC_MINT_URL = 'https://sjgant80-hub.github.io/kcc-mint/';
  // ─── Model registry ──────────────────────────────────────────────
  const WEBLLM_MODELS = {
    'llama-1b':  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',   size: '~700MB', label: '1B · fast · any laptop / phone' },
    'llama-3b':  { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC',   size: '~2GB',   label: '3B · balanced · default · most laptops' },
    'qwen-7b':   { id: 'Qwen2.5-7B-Instruct-q4f16_1-MLC',     size: '~5GB',   label: '7B · capable · needs decent GPU (M-series Mac / 8GB+ VRAM)' },
    'llama-8b':  { id: 'Llama-3.1-8B-Instruct-q4f16_1-MLC',   size: '~5GB',   label: '8B · common · needs decent GPU' },
    'llama-70b': { id: 'Llama-3.1-70B-Instruct-q4f16_1-MLC',  size: '~40GB',  label: '70B · frontier · needs serious GPU + 64GB+ RAM' },
  };
  const DEFAULT_MODEL = 'llama-3b';
  const T3_PROVIDERS = {
    anthropic: { label: 'Anthropic Claude', models: ['claude-sonnet-4-5','claude-opus-4-7','claude-haiku-4-5'], default: 'claude-sonnet-4-5', url: 'https://api.anthropic.com/v1/messages' },
    openai:    { label: 'OpenAI',           models: ['gpt-4o','gpt-4o-mini','o1-mini'],                          default: 'gpt-4o-mini',      url: 'https://api.openai.com/v1/chat/completions' },
    google:    { label: 'Google Gemini',    models: ['gemini-1.5-pro','gemini-1.5-flash','gemini-2.0-flash-exp'], default: 'gemini-1.5-flash', url: 'https://generativelanguage.googleapis.com/v1beta/models/' },
  };
  // ─── State ───────────────────────────────────────────────────────
  const STATE = {
    config: loadConfig(),
    ai: { ready: false, loading: false, progress: 0, engine: null, model: null },
    mesh: { active: false, peers: new Map(), bc: null, signal: null },
  };
  function loadConfig() {
    try { return JSON.parse(localStorage.getItem('fall-kit.config') || '{}'); }
    catch (e) { return {}; }
  }
  function saveConfig() {
    try { localStorage.setItem('fall-kit.config', JSON.stringify(STATE.config)); } catch (e) {}
  }
  // ─── DOM helpers ─────────────────────────────────────────────────
  function $(s, root) { return (root || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
  // ─── AI tier ─────────────────────────────────────────────────────
  function aiTier() { return STATE.config.ai_tier || 'T0'; }
  function renderAiChip() {
    const chip = $('#fk-ai-chip');
    if (!chip) return;
    const txt = $('#fk-ai-chip-text');
    chip.classList.remove('fk-chip-live', 'fk-chip-loading', 'fk-chip-warn');
    const tier = aiTier();
    if (tier === 'T0') { txt.textContent = 'T0 · off'; }
    else if (tier === 'T2') {
      if (STATE.ai.ready) { txt.textContent = 'T2 ' + (WEBLLM_MODELS[STATE.config.webllm_model || DEFAULT_MODEL]?.label.split(' · ')[0] || '') + ' · ready'; chip.classList.add('fk-chip-live'); }
      else if (STATE.ai.loading) { txt.textContent = 'T2 loading ' + Math.round(STATE.ai.progress) + '%'; chip.classList.add('fk-chip-loading'); }
      else { txt.textContent = 'T2 · click to load'; chip.classList.add('fk-chip-warn'); }
    } else if (tier === 'T3') {
      if (STATE.config.api_key) { txt.textContent = 'T3 ' + (T3_PROVIDERS[STATE.config.api_provider]?.label || 'BYOK') + ' · active'; chip.classList.add('fk-chip-live'); }
      else { txt.textContent = 'T3 · no key set'; chip.classList.add('fk-chip-warn'); }
    }
  }
  async function loadWebLLM(modelKey) {
    if (STATE.ai.loading) return;
    const key = modelKey || STATE.config.webllm_model || DEFAULT_MODEL;
    const model = WEBLLM_MODELS[key];
    if (!model) { console.error('fall-kit: unknown model', key); return; }
    if (STATE.ai.ready && STATE.ai.model === model.id) return;
    STATE.ai.loading = true; STATE.ai.progress = 0; renderAiChip();
    notify('Loading WebLLM · ' + model.label + ' · ' + model.size + ' first time', 'info');
    try {
      const { CreateMLCEngine } = await import('https://esm.run/@mlc-ai/web-llm@0.2.79');
      const engine = await CreateMLCEngine(model.id, {
        initProgressCallback: p => { STATE.ai.progress = (p.progress || 0) * 100; renderAiChip(); }
      });
      STATE.ai.engine = engine;
      STATE.ai.model = model.id;
      STATE.ai.ready = true;
      STATE.ai.loading = false;
      STATE.config.webllm_model = key; saveConfig();
      renderAiChip();
      notify('WebLLM ready · sovereign mode · ' + model.label.split(' · ')[0], 'ok');
    } catch (e) {
      console.error('fall-kit: WebLLM load failed', e);
      STATE.ai.loading = false; renderAiChip();
      notify('WebLLM load failed · ' + e.message, 'err');
    }
  }
  async function aiComplete(systemPrompt, userMsg, maxTokens) {
    maxTokens = maxTokens || 600;
    const tier = aiTier();
    if (tier === 'T2' && STATE.ai.ready && STATE.ai.engine) {
      const r = await STATE.ai.engine.chat.completions.create({
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMsg }],
        max_tokens: maxTokens,
      });
      return r.choices[0].message.content;
    }
    if (tier === 'T3' && STATE.config.api_key && STATE.config.api_provider) {
      return await aiCloudCall(systemPrompt, userMsg, maxTokens);
    }
    return null;
  }
  async function aiCloudCall(sys, msg, maxTokens) {
    const provider = STATE.config.api_provider;
    const key = STATE.config.api_key;
    const model = STATE.config.api_model || T3_PROVIDERS[provider]?.default;
    if (provider === 'anthropic') {
      const r = await fetch(T3_PROVIDERS.anthropic.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: maxTokens, system: sys, messages: [{ role: 'user', content: msg }] }),
      });
      if (!r.ok) throw new Error('Anthropic ' + r.status + ': ' + (await r.text()).slice(0, 200));
      const j = await r.json();
      return j.content[0].text;
    }
    if (provider === 'openai') {
      const r = await fetch(T3_PROVIDERS.openai.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'system', content: sys }, { role: 'user', content: msg }] }),
      });
      if (!r.ok) throw new Error('OpenAI ' + r.status);
      const j = await r.json();
      return j.choices[0].message.content;
    }
    if (provider === 'google') {
      const r = await fetch(T3_PROVIDERS.google.url + model + ':generateContent?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: sys + '\n\n---\n\n' + msg }] }], generationConfig: { maxOutputTokens: maxTokens } }),
      });
      if (!r.ok) throw new Error('Google ' + r.status);
      const j = await r.json();
      return j.candidates[0].content.parts[0].text;
    }
    throw new Error('unknown provider: ' + provider);
  }
  // ─── WebRTC P2P mesh (ported from canonical fallnet · fall-signal channel · Google STUN) ───
  const MESH_CHANNEL = 'fall-signal';
  const STUN_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  function meshStart(opts) {
    if (STATE.mesh.active) return;
    opts = opts || {};
    const seedId = opts.seedId || (location.pathname + '#' + Math.random().toString(36).slice(2, 8));
    STATE.mesh.seedId = seedId;
    try { STATE.mesh.bc = new BroadcastChannel(MESH_CHANNEL); }
    catch (e) { console.warn('fall-kit: BroadcastChannel unavailable'); return; }
    STATE.mesh.bc.onmessage = e => {
      const m = e.data;
      if (!m || !m.kind || m.peerId === seedId) return;
      if (opts.onMessage) opts.onMessage(m);
    };
    STATE.mesh.bc.postMessage({ kind: 'fall-kit:hello', peerId: seedId, ts: Date.now(), seedName: opts.seedName || 'unknown' });
    STATE.mesh.active = true;
    notify('Mesh active · channel ' + MESH_CHANNEL, 'ok');
  }
  function meshPost(kind, payload) {
    if (!STATE.mesh.active || !STATE.mesh.bc) return false;
    STATE.mesh.bc.postMessage({ kind: kind, peerId: STATE.mesh.seedId, ts: Date.now(), payload: payload });
    return true;
  }
  // ─── Toast ───────────────────────────────────────────────────────
  function notify(msg, kind) {
    let t = $('#fk-toast');
    if (!t) {
      t = document.createElement('div'); t.id = 'fk-toast';
      t.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%) translateY(20px);background:#c08a3a;color:#0a0a0a;padding:9px 18px;border-radius:3px;font-family:ui-monospace,Menlo,monospace;font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;opacity:0;transition:all .22s;z-index:10000;pointer-events:none';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.background = kind === 'err' ? '#a14a2a' : kind === 'ok' ? '#6b8d4a' : '#c08a3a';
    t.style.color = kind === 'err' ? '#fff' : '#0a0a0a';
    t.style.opacity = '1';
    t.style.transform = 'translateX(-50%) translateY(0)';
    clearTimeout(t._to);
    t._to = setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateX(-50%) translateY(20px)'; }, 2400);
  }
  // ─── Settings modal ──────────────────────────────────────────────
  function openSettings() {
    let bg = $('#fk-modal-bg');
    if (!bg) {
      bg = document.createElement('div'); bg.id = 'fk-modal-bg';
      bg.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.72);display:flex;align-items:flex-start;justify-content:center;padding:60px 16px;overflow-y:auto;z-index:9999';
      bg.onclick = e => { if (e.target.id === 'fk-modal-bg') closeSettings(); };
      document.body.appendChild(bg);
    }
    const tier = aiTier();
    const provider = STATE.config.api_provider || 'anthropic';
    const providerCfg = T3_PROVIDERS[provider];
    bg.innerHTML = `
      <div style="background:#13121a;border:1px solid #c08a3a;border-radius:5px;max-width:600px;width:100%;padding:22px 24px;color:#ebe3d2;font-family:system-ui,-apple-system,sans-serif;font-size:13.5px;line-height:1.55">
        <div style="margin-bottom:14px"><label style="display:block;font-size:11px;color:#a89e88;letter-spacing:.04em;margin-bottom:6px;text-transform:uppercase">Tier</label>
          <select id="fk-tier" style="width:100%;padding:8px 11px;background:#1a1922;border:1px solid #3a342c;color:#ebe3d2;border-radius:3px;font-size:13.5px;font-family:inherit">
            <option value="T0"${tier==='T0'?' selected':''}>T0 · off (default · the seed works fully without AI)</option>
            <option value="T2"${tier==='T2'?' selected':''}>T2 · WebLLM in-browser · sovereign · pick a model below</option>
            <option value="T3"${tier==='T3'?' selected':''}>T3 · BYOK · Anthropic / OpenAI / Google · stored in your browser only</option>
          </select>
        </div>
        <div id="fk-t2-block" style="display:${tier==='T2'?'block':'none'};margin-bottom:14px;padding:12px 14px;background:#1a1922;border:1px solid #2a2934;border-radius:4px">
          <label style="display:block;font-size:11px;color:#a89e88;letter-spacing:.04em;margin-bottom:6px;text-transform:uppercase">WebLLM model · 1B → 70B cascade</label>
          <select id="fk-model" style="width:100%;padding:8px 11px;background:#22212c;border:1px solid #3a342c;color:#ebe3d2;border-radius:3px;font-size:13px;font-family:inherit">
            ${Object.entries(WEBLLM_MODELS).map(([k,m]) => `<option value="${k}"${(STATE.config.webllm_model||DEFAULT_MODEL)===k?' selected':''}>${esc(m.label)} · ${esc(m.size)}</option>`).join('')}
          </select>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <button id="fk-load-llm" style="padding:7px 14px;background:#c08a3a;color:#0a0a0a;border:none;border-radius:3px;font-weight:600;font-size:12px;cursor:pointer;font-family:inherit">${STATE.ai.ready?'✓ Loaded · switch':'Load model (one-time download)'}</button>
            <span id="fk-llm-status" style="font-family:ui-monospace,Menlo,monospace;font-size:10px;color:#a89e88;letter-spacing:.04em">${STATE.ai.ready?'ready':STATE.ai.loading?Math.round(STATE.ai.progress)+'%':'not loaded'}</span>
          </div>
          <div style="margin-top:8px;font-size:11px;color:#6e6a5e;line-height:1.55">First load downloads the model from @mlc-ai/web-llm CDN. Cached forever after. Inference is 100% local — open DevTools → Network during use, nothing leaves.</div>
        </div>
        <div id="fk-t3-block" style="display:${tier==='T3'?'block':'none'};margin-bottom:14px;padding:12px 14px;background:#1a1922;border:1px solid #2a2934;border-radius:4px">
          <label style="display:block;font-size:11px;color:#a89e88;letter-spacing:.04em;margin-bottom:6px;text-transform:uppercase">BYOK provider</label>
          <select id="fk-provider" style="width:100%;padding:8px 11px;background:#22212c;border:1px solid #3a342c;color:#ebe3d2;border-radius:3px;font-size:13px;font-family:inherit;margin-bottom:10px">
            ${Object.entries(T3_PROVIDERS).map(([k,p]) => `<option value="${k}"${provider===k?' selected':''}>${esc(p.label)}</option>`).join('')}
          </select>
          <label style="display:block;font-size:11px;color:#a89e88;letter-spacing:.04em;margin-bottom:6px;text-transform:uppercase">Model</label>
          <select id="fk-api-model" style="width:100%;padding:8px 11px;background:#22212c;border:1px solid #3a342c;color:#ebe3d2;border-radius:3px;font-size:13px;font-family:inherit;margin-bottom:10px">
            ${providerCfg.models.map(m => `<option value="${m}"${(STATE.config.api_model||providerCfg.default)===m?' selected':''}>${esc(m)}</option>`).join('')}
          </select>
          <label style="display:block;font-size:11px;color:#a89e88;letter-spacing:.04em;margin-bottom:6px;text-transform:uppercase">API key</label>
          <input type="password" id="fk-key" value="${esc(STATE.config.api_key || '')}" placeholder="${STATE.config.api_key ? '(set · leave empty to keep)' : 'sk-ant-... or sk-... or AIza...'}" autocomplete="off" style="width:100%;padding:8px 11px;background:#22212c;border:1px solid #3a342c;color:#ebe3d2;border-radius:3px;font-size:13px;font-family:ui-monospace,Menlo,monospace">
          <div style="margin-top:8px;font-size:11px;color:#6e6a5e;line-height:1.55">Key lives in this browser only (localStorage). Sent direct to the provider — never to us. Wipe with Reset.</div>
        </div>
        <div style="margin-bottom:14px;padding:12px 14px;background:#1a1922;border:1px solid #2a2934;border-radius:4px">
          <label style="display:block;font-size:11px;color:#a89e88;letter-spacing:.04em;margin-bottom:6px;text-transform:uppercase">Cross-seed mesh</label>
          <div style="display:flex;gap:8px;align-items:center">
            <button id="fk-mesh-toggle" style="padding:6px 12px;background:${STATE.mesh.active?'#6b8d4a':'#1a1922'};color:${STATE.mesh.active?'#fff':'#a89e88'};border:1px solid ${STATE.mesh.active?'#6b8d4a':'#3a342c'};border-radius:3px;font-size:11px;cursor:pointer;font-family:inherit">${STATE.mesh.active?'✓ Active · disconnect':'Activate mesh'}</button>
            <span style="font-family:ui-monospace,Menlo,monospace;font-size:10px;color:#6e6a5e;letter-spacing:.04em">channel · <code style="background:#22212c;padding:1px 5px;border-radius:2px">${MESH_CHANNEL}</code></span>
          </div>
          <div style="margin-top:8px;font-size:11px;color:#6e6a5e;line-height:1.55">BroadcastChannel for same-device · WebRTC for cross-device (planned). Other estate seeds on the same channel discover each other automatically.</div>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
          <button onclick="FallKit.closeSettings()" style="padding:7px 14px;background:transparent;color:#a89e88;border:1px solid #3a342c;border-radius:3px;font-size:12px;cursor:pointer;font-family:inherit">Close</button>
          <button id="fk-save" style="padding:7px 14px;background:#c08a3a;color:#0a0a0a;border:none;border-radius:3px;font-weight:600;font-size:12px;cursor:pointer;font-family:inherit">Save</button>
        </div>
      </div>`;
    // Wire interactions
    $('#fk-tier').onchange = () => {
      const t = $('#fk-tier').value;
      $('#fk-t2-block').style.display = t === 'T2' ? 'block' : 'none';
      $('#fk-t3-block').style.display = t === 'T3' ? 'block' : 'none';
    };
    $('#fk-provider') && ($('#fk-provider').onchange = () => {
      const p = $('#fk-provider').value;
      const sel = $('#fk-api-model');
      sel.innerHTML = T3_PROVIDERS[p].models.map(m => `<option value="${m}">${esc(m)}</option>`).join('');
    });
    $('#fk-load-llm') && ($('#fk-load-llm').onclick = () => {
      const m = $('#fk-model').value;
      loadWebLLM(m);
    });
    $('#fk-mesh-toggle').onclick = () => {
      if (STATE.mesh.active) { STATE.mesh.bc?.close(); STATE.mesh.active = false; STATE.mesh.bc = null; notify('Mesh disconnected'); }
      else meshStart({ seedName: STATE.config.seedName || 'seed' });
      openSettings();  // refresh modal
    };
    $('#fk-save').onclick = () => {
      STATE.config.ai_tier = $('#fk-tier').value;
      if ($('#fk-model')) STATE.config.webllm_model = $('#fk-model').value;
      if ($('#fk-provider')) STATE.config.api_provider = $('#fk-provider').value;
      if ($('#fk-api-model')) STATE.config.api_model = $('#fk-api-model').value;
      const newKey = $('#fk-key')?.value;
      if (newKey) STATE.config.api_key = newKey;
      saveConfig(); renderAiChip(); notify('Saved', 'ok'); closeSettings();
    };
  }
  function closeSettings() { const bg = $('#fk-modal-bg'); if (bg) bg.remove(); }
  // ─── Help section (returns HTML string for inclusion in seed Help tabs) ───
  function helpSection() {
    return `<div style="background:rgba(192,138,58,.05);border:1px solid #3a342c;border-radius:4px;padding:18px 22px;margin:14px 0">
      <p style="font-size:13px;color:#a89e88;line-height:1.7;margin-bottom:10px">This seed runs fully without AI (<strong style="color:#c08a3a">T0</strong>, default). Enable a tier in settings if you want AI-assist features:</p>
      <table style="width:100%;border-collapse:collapse;font-size:12.5px">
        <thead><tr><th style="padding:6px 10px;text-align:left;background:rgba(0,0,0,.2);font-family:ui-monospace,Menlo,monospace;font-size:10px;color:#a89e88;letter-spacing:.08em;text-transform:uppercase">Tier</th><th style="padding:6px 10px;text-align:left;background:rgba(0,0,0,.2);font-family:ui-monospace,Menlo,monospace;font-size:10px;color:#a89e88;letter-spacing:.08em;text-transform:uppercase">What it is</th></tr></thead>
        <tbody>
          <tr><td style="padding:6px 10px;border-top:1px solid #2a2934;color:#c08a3a;font-weight:600">T0</td><td style="padding:6px 10px;border-top:1px solid #2a2934;color:#a89e88">Off. The seed works fully. No AI · no downloads · no API calls.</td></tr>
          <tr><td style="padding:6px 10px;border-top:1px solid #2a2934;color:#c08a3a;font-weight:600">T2</td><td style="padding:6px 10px;border-top:1px solid #2a2934;color:#a89e88">WebLLM in-browser. Pick a model: 1B (700MB, fast) → 3B (2GB, balanced) → 7B (5GB, capable) → 70B (40GB, frontier). One-time download, runs offline forever after. Zero data leaves your device.</td></tr>
          <tr><td style="padding:6px 10px;border-top:1px solid #2a2934;color:#c08a3a;font-weight:600">T3</td><td style="padding:6px 10px;border-top:1px solid #2a2934;color:#a89e88">BYOK · Anthropic Claude · OpenAI GPT · Google Gemini. You bring the API key, you pay the provider direct. Key stays in your browser, sent direct to the provider, never proxied.</td></tr>
        </tbody>
      </table>
      <p style="font-size:12px;color:#6e6a5e;line-height:1.6;margin-top:10px">Open the AI chip in the header to switch tier or check status. Cross-seed mesh activates a BroadcastChannel on <code style="background:#1a1922;padding:1px 5px;border-radius:2px">${MESH_CHANNEL}</code> so other estate seeds on the same device discover this one.</p>
    </div>`;
  }
  // ─── CSS for AI chip ─────────────────────────────────────────────
  function injectCss() {
    const s = document.createElement('style');
    s.id = 'fk-css';
    s.textContent = `
      #fk-ai-chip { display:inline-flex; align-items:center; gap:6px; padding:4px 9px; border-radius:3px; font-family:ui-monospace,Menlo,monospace; font-size:10px; letter-spacing:.08em; text-transform:uppercase; font-weight:600; cursor:pointer; border:1px solid #3a342c; background:#1a1922; color:#a89e88; user-select:none; vertical-align:middle }
      #fk-ai-chip:hover { border-color:#c08a3a; color:#ebe3d2 }
      #fk-ai-chip.fk-chip-live { border-color:#6b8d4a; color:#6b8d4a; background:rgba(107,141,74,.10) }
      #fk-ai-chip.fk-chip-loading { border-color:#e8a83a; color:#e8a83a; background:rgba(232,168,58,.10) }
      #fk-ai-chip.fk-chip-warn { border-color:#a14a2a; color:#a14a2a; background:rgba(161,74,42,.08) }
      #fk-ai-chip .fk-dot { width:6px; height:6px; border-radius:50%; background:currentColor; flex-shrink:0 }
      #fk-ai-chip.fk-chip-loading .fk-dot { animation:fk-pulse 1s infinite }
      @keyframes fk-pulse { 0%,100%{opacity:1}50%{opacity:.3} }
      .fk-ai-assist { display:inline-flex; align-items:center; gap:5px; padding:4px 9px; font-size:11px; border:1px solid #c08a3a; color:#c08a3a; background:transparent; border-radius:3px; cursor:pointer; font-family:inherit }
      .fk-ai-assist:hover { background:#c08a3a; color:#0a0a0a }
      .fk-ai-assist::before { content:'✦'; font-size:12px }
    `;
    document.head.appendChild(s);
  }
  // ─── KCC Mint launcher (v1.2 · fork-this-seed shortcut) ──────────
  function openMint() {
    const slug = (STATE.config.seedName || location.hostname.split('.')[0] || 'seed').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    const url = location.href.split('?')[0].split('#')[0];
    const params = new URLSearchParams({ fork: '1', parent_slug: slug, parent_name: name, parent_url: url, parent_desc: desc });
  }
  // ─── Init ────────────────────────────────────────────────────────
  function init(opts) {
    opts = opts || {};
    injectCss();
    if (opts.seedName) STATE.config.seedName = opts.seedName;
    if ($('#fk-ai-chip')) { renderAiChip(); return { version: FALL_KIT_VERSION, mounted: false }; }
    const chip = document.createElement('button');
    chip.id = 'fk-ai-chip';
    chip.title = 'AI cascade · click to configure tier and model';
    chip.innerHTML = '<span class="fk-dot"></span><span id="fk-ai-chip-text">T0 · off</span>';
    chip.onclick = openSettings;
    // Try anchor first, fall back to floating bottom-right
    const anchor = opts.chipAnchor ? $(opts.chipAnchor) : null;
    if (anchor) { anchor.appendChild(chip); }
    else {
      chip.style.cssText += ';position:fixed;bottom:14px;left:14px;z-index:9998;box-shadow:0 4px 14px rgba(0,0,0,.4)';
      document.body.appendChild(chip);
    }
    // v1.2 · floating mint button next to chip
    if (!$('#fk-mint-btn') && !opts.hideMint) {
      const mintBtn = document.createElement('button');
      mintBtn.id = 'fk-mint-btn';
      mintBtn.title = 'Mint a fork of this seed as a KCC bundle · provenance economy';
      mintBtn.innerHTML = '<span style="font-size:13px">✦</span> mint fork';
      mintBtn.style.cssText = 'position:fixed;bottom:14px;left:130px;z-index:9998;display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:3px;font-family:ui-monospace,Menlo,monospace;font-size:10px;letter-spacing:.08em;text-transform:uppercase;font-weight:600;cursor:pointer;border:1px solid #c08a3a;color:#c08a3a;background:rgba(10,10,15,.7);box-shadow:0 4px 14px rgba(0,0,0,.4)';
      mintBtn.onmouseover = () => { mintBtn.style.background = '#c08a3a'; mintBtn.style.color = '#0a0a0a'; };
      mintBtn.onmouseout  = () => { mintBtn.style.background = 'rgba(10,10,15,.7)'; mintBtn.style.color = '#c08a3a'; };
      mintBtn.onclick = openMint;
      document.body.appendChild(mintBtn);
    }
    renderAiChip();
    return { version: FALL_KIT_VERSION, mounted: true };
  }
  // ─── Public API ──────────────────────────────────────────────────
  root.FallKit = {
    version: FALL_KIT_VERSION,
    init: init,
    aiTier: aiTier,
    aiComplete: aiComplete,
    loadWebLLM: loadWebLLM,
    openSettings: openSettings,
    closeSettings: closeSettings,
    renderAiChip: renderAiChip,
    helpSection: helpSection,
    meshStart: meshStart,
    meshPost: meshPost,
    notify: notify,
    openMint: openMint,  // v1.2 · launch kcc-mint with this seed prefilled as parent
    MODELS: WEBLLM_MODELS,
    PROVIDERS: T3_PROVIDERS,
    state: STATE,
  };
})(typeof window !== 'undefined' ? window : globalThis);
  // fall-kit init · auto-mounts a floating AI chip bottom-left
  (function () {
    function go() { if (typeof FallKit !== 'undefined') FallKit.init({ seedName: "fallaudio" }); }
    else go();
  })();
/* ══════════════════════════════════════════════════════════════════════
   FallAudio · sovereign audition wedge · prime 1439
   single file · vanilla JS · web audio API + MediaRecorder + getUserMedia
   ══════════════════════════════════════════════════════════════════════ */
const TOOLNAME='fallaudio', PRIME=1439, VERSION='1.0.0';
/* ── state ─────────────────────────── */
const state={
  ac:null,             // AudioContext
  buffer:null,         // Float32Array (mono working buffer)
  sampleRate:48000,
  selStart:0,          // sample idx
  selEnd:0,            // sample idx
  clipboard:null,      // Float32Array
  view:{offset:0,zoom:1}, // px-per-sec base 100
  playing:false,
  playSource:null,
  playStartedAt:0,     // ac.currentTime when play began
  playOffsetSec:0,     // where in buffer we are
  recording:false,
  recPaused:false,
  mediaRec:null,
  recChunks:[],
  recStream:null,
  recStart:0,
  recElapsed:0,
  rawBlob:null,        // last MediaRecorder blob (webm/opus)
  vuAnalyser:null,
  vuRaf:null,
  vuPeak:0,
  history:[],          // undo stack
  clips:[],            // {id,name,buffer,sampleRate,dur}
  activeClipId:null,
  settings:{anthropicKey:'',openaiKey:'',geminiKey:'',openrouterKey:''}
};
/* ── persistence (localStorage for settings + clips meta + IndexedDB for clip buffers) ─ */
function loadSettings(){try{const s=JSON.parse(localStorage.getItem('fallaudio.settings')||'{}');Object.assign(state.settings,s)}catch(e){}}
function saveSettings(){localStorage.setItem('fallaudio.settings',JSON.stringify(state.settings))}
/* ── audio context ─────────────────── */
/* ── utility ──────────────────────── */
function fmtTime(sec){if(!isFinite(sec))return '00:00.000';sec=Math.max(0,sec);const m=Math.floor(sec/60),s=Math.floor(sec%60),ms=Math.floor((sec-Math.floor(sec))*1000);return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(ms).padStart(3,'0')}
function fmtDurShort(sec){if(sec<1)return Math.round(sec*1000)+'ms';if(sec<60)return sec.toFixed(2)+'s';const m=Math.floor(sec/60),s=Math.floor(sec%60);return m+':'+String(s).padStart(2,'0')}
/* ── buffer ops ────────────────────── */
function pushHistory(){if(!state.buffer)return;state.history.push(new Float32Array(state.buffer));if(state.history.length>10)state.history.shift()}
function undo(){if(!state.history.length)return toast('nothing to undo');state.buffer=state.history.pop();state.selStart=state.selEnd=0;render();updateInfo();toast('undone')}
function setBuffer(arr,sr){
  state.buffer=arr instanceof Float32Array?arr:new Float32Array(arr);
  if(sr)state.sampleRate=sr;
  state.selStart=state.selEnd=0;
  state.view.offset=0;
  fitZoom();
  render();
  updateInfo();
}
function updateInfo(){
  const dur=state.buffer.length/state.sampleRate;
  el.textContent=fmtDurShort(dur)+' · '+state.sampleRate+'Hz · '+state.buffer.length.toLocaleString()+' samples';
  const dSel=state.selEnd-state.selStart;
}
/* selection helpers - returns active range [s,e) - whole buffer if no selection */
function activeRange(){if(state.selEnd>state.selStart)return [state.selStart,state.selEnd];return [0,state.buffer?state.buffer.length:0]}
function hasSelection(){return state.selEnd>state.selStart}
/* ops */
function opCut(){if(!state.buffer)return;const [s,e]=activeRange();if(!hasSelection())return toast('select a region first');pushHistory();state.clipboard=state.buffer.slice(s,e);const nb=new Float32Array(state.buffer.length-(e-s));nb.set(state.buffer.subarray(0,s),0);nb.set(state.buffer.subarray(e),s);state.buffer=nb;state.selStart=state.selEnd=s;render();updateInfo();toast('cut '+(e-s)+' samples')}
function opCopy(){if(!hasSelection())return toast('select a region first');const [s,e]=activeRange();state.clipboard=state.buffer.slice(s,e);toast('copied '+(e-s)+' samples')}
function opPaste(){if(!state.buffer)return setBuffer(state.clipboard?new Float32Array(state.clipboard):new Float32Array(0),state.sampleRate);if(!state.clipboard)return toast('clipboard empty');pushHistory();const at=hasSelection()?state.selStart:Math.round(state.playOffsetSec*state.sampleRate);const nb=new Float32Array(state.buffer.length+state.clipboard.length);nb.set(state.buffer.subarray(0,at),0);nb.set(state.clipboard,at);nb.set(state.buffer.subarray(at),at+state.clipboard.length);state.buffer=nb;state.selStart=at;state.selEnd=at+state.clipboard.length;render();updateInfo();toast('pasted')}
function opTrim(){if(!hasSelection())return toast('select a region first');pushHistory();const [s,e]=activeRange();state.buffer=state.buffer.slice(s,e);state.selStart=state.selEnd=0;render();updateInfo();toast('trimmed to selection')}
function opSilence(){if(!hasSelection())return toast('select a region first');pushHistory();const [s,e]=activeRange();for(let i=s;i<e;i++)state.buffer[i]=0;render();toast('silenced')}
function opFadeIn(){if(!state.buffer)return;pushHistory();const [s,e]=activeRange();const n=e-s;for(let i=0;i<n;i++)state.buffer[s+i]*=i/n;render();toast('fade in')}
function opFadeOut(){if(!state.buffer)return;pushHistory();const [s,e]=activeRange();const n=e-s;for(let i=0;i<n;i++)state.buffer[s+i]*=1-i/n;render();toast('fade out')}
function opNormalize(){if(!state.buffer)return;pushHistory();const [s,e]=activeRange();let peak=0;for(let i=s;i<e;i++){const a=Math.abs(state.buffer[i]);if(a>peak)peak=a}if(peak<1e-6)return toast('signal is silent');const g=0.99/peak;for(let i=s;i<e;i++)state.buffer[i]*=g;render();toast('normalized · gain '+(20*Math.log10(g)).toFixed(1)+'dB')}
function opReverse(){if(!state.buffer)return;pushHistory();const [s,e]=activeRange();const half=Math.floor((e-s)/2);for(let i=0;i<half;i++){const a=state.buffer[s+i],b=state.buffer[e-1-i];state.buffer[s+i]=b;state.buffer[e-1-i]=a}render();toast('reversed')}
function opTrimSilence(thr){
  if(!state.buffer)return;
  pushHistory();
  thr=thr||0.005;
  let s=0,e=state.buffer.length;
  while(s<e&&Math.abs(state.buffer[s])<thr)s++;
  while(e>s&&Math.abs(state.buffer[e-1])<thr)e--;
  if(s>0||e<state.buffer.length){state.buffer=state.buffer.slice(s,e);state.selStart=state.selEnd=0;render();updateInfo();toast('trimmed '+s+' + '+(state.buffer.length+s-e+s)+' silent samples')}
  else toast('no silence at edges')
}
/* gain & dsp */
function applyGainDb(db,range){if(!state.buffer)return;pushHistory();const [s,e]=range||activeRange();const g=Math.pow(10,db/20);for(let i=s;i<e;i++)state.buffer[i]*=g;render();toast('gain '+db.toFixed(1)+'dB')}
/* offline render through filter / resample */
async function offlineProcess(rangeOnly,builder){
  if(!state.buffer)return;
  const [s,e]=rangeOnly?activeRange():[0,state.buffer.length];
  const len=e-s;
  if(len<2)return toast('selection too short');
  pushHistory();
  // build AudioBuffer for the segment
  const segLen=len;
  const ctx=new OfflineAudioContext(1,segLen,state.sampleRate);
  const ab=ctx.createBuffer(1,segLen,state.sampleRate);
  ab.copyToChannel(state.buffer.subarray(s,e),0);
  const src=ctx.createBufferSource();src.buffer=ab;
  const last=builder(ctx,src);
  last.connect(ctx.destination);
  src.start(0);
  const rendered=await ctx.startRendering();
  const out=rendered.getChannelData(0);
  // splice back
  const nb=new Float32Array(state.buffer.length-len+out.length);
  nb.set(state.buffer.subarray(0,s),0);
  nb.set(out,s);
  nb.set(state.buffer.subarray(e),s+out.length);
  state.buffer=nb;
  if(rangeOnly){state.selStart=s;state.selEnd=s+out.length}
  render();updateInfo()
}
async function applyFilter(type,freq,range){
  await offlineProcess(range==='sel',(ctx,src)=>{const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;src.connect(f);return f})
}
async function applySpeed(speed,range){
  if(!state.buffer)return;
  const [s,e]=range==='sel'?activeRange():[0,state.buffer.length];
  const len=e-s;if(len<2)return;
  pushHistory();
  const outLen=Math.max(1,Math.round(len/speed));
  const ctx=new OfflineAudioContext(1,outLen,state.sampleRate);
  const ab=ctx.createBuffer(1,len,state.sampleRate);
  ab.copyToChannel(state.buffer.subarray(s,e),0);
  const src=ctx.createBufferSource();src.buffer=ab;src.playbackRate.value=speed;src.connect(ctx.destination);src.start(0);
  const rendered=await ctx.startRendering();
  const out=rendered.getChannelData(0);
  const nb=new Float32Array(state.buffer.length-len+out.length);
  nb.set(state.buffer.subarray(0,s),0);
  nb.set(out,s);
  nb.set(state.buffer.subarray(e),s+out.length);
  state.buffer=nb;
  if(range==='sel'){state.selStart=s;state.selEnd=s+out.length}
  render();updateInfo();toast('speed '+speed.toFixed(2)+'×')
}
/* ── recording ─────────────────────── */
async function startRecord(){
  if(state.recording)return;
  ensureAC();
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:false}});
    state.recStream=stream;
    state.recChunks=[];
    state.rawBlob=null;
    // VU meter
    const ac=state.ac;
    const src=ac.createMediaStreamSource(stream);
    const an=ac.createAnalyser();an.fftSize=1024;an.smoothingTimeConstant=0.6;src.connect(an);state.vuAnalyser=an;
    runVU();
    // MediaRecorder
    let mime='audio/webm;codecs=opus';
    if(!MediaRecorder.isTypeSupported(mime))mime=MediaRecorder.isTypeSupported('audio/webm')?'audio/webm':(MediaRecorder.isTypeSupported('audio/mp4')?'audio/mp4':'');
    state.mediaRec=new MediaRecorder(stream, mime?{mimeType:mime}:undefined);
    state.mediaRec.ondataavailable=e=>{if(e.data&&e.data.size)state.recChunks.push(e.data)};
    state.mediaRec.onstop=async ()=>{
      const blob=new Blob(state.recChunks,{type:state.mediaRec.mimeType||'audio/webm'});
      state.rawBlob=blob;
      try{
        const arrBuf=await blob.arrayBuffer();
        const decoded=await ensureAC().decodeAudioData(arrBuf);
        // collapse to mono
        const mono=new Float32Array(decoded.length);
        for(let c=0;c<decoded.numberOfChannels;c++){const ch=decoded.getChannelData(c);for(let i=0;i<decoded.length;i++)mono[i]+=ch[i]/decoded.numberOfChannels}
        setBuffer(mono,decoded.sampleRate);
        toast('recording captured · '+fmtDurShort(decoded.length/decoded.sampleRate));
      }catch(err){toast('decode failed: '+err.message)}
      // cleanup
      stream.getTracks().forEach(t=>t.stop());
      state.recStream=null;state.vuAnalyser=null;cancelAnimationFrame(state.vuRaf);
    };
    state.mediaRec.start(250);
    state.recording=true;state.recPaused=false;state.recStart=performance.now();state.recElapsed=0;
    runRecTimer();
  }catch(err){
    toast('mic denied: '+err.message+' (need https or file://)');
  }
}
function runVU(){
  if(!state.vuAnalyser)return;
  const a=state.vuAnalyser;const buf=new Float32Array(a.fftSize);a.getFloatTimeDomainData(buf);
  let sum=0,pk=0;for(let i=0;i<buf.length;i++){const v=buf[i];sum+=v*v;const av=Math.abs(v);if(av>pk)pk=av}
  const rms=Math.sqrt(sum/buf.length);
  state.vuPeak=Math.max(state.vuPeak*0.94,pk);
  state.vuRaf=requestAnimationFrame(runVU);
}
/* ── loading from file ─────────────── */
async function loadFile(file){
  if(!file)return;
  toast('decoding '+file.name+'...');
  try{
    const buf=await file.arrayBuffer();
    const decoded=await ensureAC().decodeAudioData(buf);
    const mono=new Float32Array(decoded.length);
    for(let c=0;c<decoded.numberOfChannels;c++){const ch=decoded.getChannelData(c);for(let i=0;i<decoded.length;i++)mono[i]+=ch[i]/decoded.numberOfChannels}
    setBuffer(mono,decoded.sampleRate);
    state.history=[];
    toast('loaded '+file.name+' · '+fmtDurShort(decoded.length/decoded.sampleRate));
  }catch(err){toast('failed to decode: '+err.message)}
}
/* ── playback ──────────────────────── */
function play(fromSec){
  if(!state.buffer||!state.buffer.length)return;
  stopPlay();
  ensureAC();
  const ac=state.ac;
  const ab=ac.createBuffer(1,state.buffer.length,state.sampleRate);
  ab.copyToChannel(state.buffer,0);
  const src=ac.createBufferSource();src.buffer=ab;src.connect(ac.destination);
  const offset=Math.max(0,Math.min(state.buffer.length/state.sampleRate-0.01,fromSec!=null?fromSec:state.playOffsetSec));
  state.playStartedAt=ac.currentTime;
  state.playOffsetSec=offset;
  src.start(0,offset);
  state.playSource=src;state.playing=true;
  runPlayhead();
}
function togglePlay(){if(state.playing){state.playOffsetSec+=state.ac.currentTime-state.playStartedAt;stopPlay()}else{play()}}
function runPlayhead(){
  if(!state.playing)return;
  const ac=state.ac;
  const t=state.playOffsetSec+(ac.currentTime-state.playStartedAt);
  render();
  requestAnimationFrame(runPlayhead);
}
/* ── waveform rendering ────────────── */
function sizeCanvas(){
  for(const c of [w,h]){const r=c.getBoundingClientRect();c.width=Math.max(2,r.width*dpr);c.height=Math.max(2,r.height*dpr)}
}
function render(){
  if(!c.width)sizeCanvas();
  const ctx=c.getContext('2d');
  ctx.fillStyle='#0b0a0f';ctx.fillRect(0,0,W,H);
  // grid
  ctx.strokeStyle='#1f1e28';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(0,H/2);ctx.lineTo(W,H/2);ctx.stroke();
  if(!state.buffer||!state.buffer.length){drawRuler();return}
  const buf=state.buffer;
  // pixels per sample
  const pps=state.view.zoom*100/state.sampleRate;
  const startSample=Math.max(0,Math.floor(state.view.offset/pps));
  const samplesPerPx=Math.max(1,Math.floor(1/pps));
  // selection
  const selS=Math.min(state.selStart,state.selEnd),selE=Math.max(state.selStart,state.selEnd);
  if(selE>selS){
    const x1=(selS-startSample)*pps,x2=(selE-startSample)*pps;
    ctx.fillStyle='rgba(184,151,74,0.18)';
    ctx.fillRect(x1,0,x2-x1,H);
    ctx.strokeStyle='rgba(184,151,74,0.6)';
    ctx.beginPath();ctx.moveTo(x1,0);ctx.lineTo(x1,H);ctx.moveTo(x2,0);ctx.lineTo(x2,H);ctx.stroke();
  }
  // waveform - per-pixel min/max
  ctx.strokeStyle='#b8974a';ctx.lineWidth=1*dpr;
  ctx.beginPath();
  const visiblePx=Math.ceil(W);
  for(let px=0;px<visiblePx;px++){
    const sStart=startSample+Math.floor(px/pps);
    const sEnd=Math.min(buf.length,sStart+samplesPerPx);
    if(sStart>=buf.length)break;
    let mn=Infinity,mx=-Infinity;
    for(let i=sStart;i<sEnd;i++){const v=buf[i];if(v<mn)mn=v;if(v>mx)mx=v}
    const y1=H/2-mx*H/2*0.92;
    const y2=H/2-mn*H/2*0.92;
    ctx.moveTo(px,y1);
    ctx.lineTo(px,y2);
  }
  ctx.stroke();
  // playhead
  const playT=state.playing?state.playOffsetSec+(state.ac.currentTime-state.playStartedAt):state.playOffsetSec;
  const playSample=playT*state.sampleRate;
  const px=(playSample-startSample)*pps;
  if(px>=0&&px<=W){ctx.strokeStyle='#ff8c00';ctx.lineWidth=1.5*dpr;ctx.beginPath();ctx.moveTo(px,0);ctx.lineTo(px,H);ctx.stroke()}
  drawRuler();
}
function drawRuler(){
  if(!c.width)sizeCanvas();
  const ctx=c.getContext('2d');
  ctx.fillStyle='#13121a';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#6e6a5e';ctx.font=(10*dpr)+'px IBM Plex Mono, monospace';
  ctx.strokeStyle='#2a2934';ctx.lineWidth=1;
  const pps=state.view.zoom*100/state.sampleRate; // px per sample
  const ppsec=pps*state.sampleRate; // px per second
  if(ppsec<=0)return;
  // tick spacing
  let step=1;
  if(ppsec<20)step=10;else if(ppsec<60)step=5;else if(ppsec<200)step=1;else if(ppsec<800)step=0.5;else step=0.1;
  const startSec=state.view.offset/Math.max(pps,1e-9)/state.sampleRate;
  const endSec=startSec+W/ppsec;
  for(let t=Math.ceil(startSec/step)*step;t<=endSec;t+=step){
    const x=(t-startSec)*ppsec;
    ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H*0.5);ctx.stroke();
    ctx.fillText(fmtDurShort(t),x+3*dpr,H-3*dpr);
  }
}
/* ── canvas interaction ────────────── */
function setupCanvas(){
  let dragging=false,dragAnchor=0,shiftHeld=false;
  c.addEventListener('mousedown',e=>{
    if(!state.buffer)return;
    const r=c.getBoundingClientRect();const x=e.clientX-r.left;
    const sample=Math.max(0,Math.min(state.buffer.length,pxToSample(x)));
    if(e.shiftKey&&state.selEnd>state.selStart){state.selEnd=sample;if(state.selEnd<state.selStart){const t=state.selEnd;state.selEnd=state.selStart;state.selStart=t}}
    else{dragAnchor=sample;state.selStart=sample;state.selEnd=sample}
    dragging=true;shiftHeld=e.shiftKey;
    state.playOffsetSec=sample/state.sampleRate;
    render();updateInfo();
  });
    if(!dragging||!state.buffer)return;
    const r=c.getBoundingClientRect();const x=e.clientX-r.left;
    const sample=Math.max(0,Math.min(state.buffer.length,pxToSample(x)));
    if(shiftHeld){state.selEnd=sample;if(state.selEnd<state.selStart){const t=state.selEnd;state.selEnd=state.selStart;state.selStart=t}}
    else{state.selStart=Math.min(dragAnchor,sample);state.selEnd=Math.max(dragAnchor,sample)}
    render();updateInfo();
  });
  // wheel - zoom horizontally
  c.addEventListener('wheel',e=>{
    if(!state.buffer)return;e.preventDefault();
    const pps=state.view.zoom*100/state.sampleRate;
    const sampleAtCursor=state.view.offset/pps+x/pps;
    if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){
      // pan
      state.view.offset+=e.deltaX||e.deltaY;
      state.view.offset=Math.max(0,Math.min(state.buffer.length*pps-c.width,state.view.offset));
    }else{
      const factor=Math.pow(1.0015,-e.deltaY);
      state.view.zoom=Math.max(.01,Math.min(200,state.view.zoom*factor));
      const npps=state.view.zoom*100/state.sampleRate;
      state.view.offset=sampleAtCursor*npps-x;
      state.view.offset=Math.max(0,state.view.offset);
    }
    render();updateInfo();
  },{passive:false});
  // dropzone
  ['dragenter','dragover'].forEach(ev=>host.addEventListener(ev,e=>{e.preventDefault();host.classList.add('dragover')}));
  ['dragleave','drop'].forEach(ev=>host.addEventListener(ev,e=>{e.preventDefault();host.classList.remove('dragover')}));
  host.addEventListener('drop',e=>{const f=e.dataTransfer.files&&e.dataTransfer.files[0];if(f)loadFile(f)});
  // page-level drop too
  document.body.addEventListener('dragover',e=>e.preventDefault());
  document.body.addEventListener('drop',e=>{e.preventDefault();const f=e.dataTransfer.files&&e.dataTransfer.files[0];if(f)loadFile(f)});
}
/* ── WAV export ────────────────────── */
function bufToWav(buffer, sampleRate) {
  const len = buffer.length * 2; // 16-bit
  const ab = new ArrayBuffer(44 + len);
  const view = new DataView(ab);
  let off = 0;
  const writeStr = s => { for (let i = 0; i < s.length; i++) view.setUint8(off++, s.charCodeAt(i)) };
  writeStr('RIFF');
  view.setUint32(off, 36 + len, true); off += 4;
  writeStr('WAVEfmt ');
  view.setUint32(off, 16, true); off += 4;
  view.setUint16(off, 1, true); off += 2; // PCM
  view.setUint16(off, 1, true); off += 2; // mono
  view.setUint32(off, sampleRate, true); off += 4;
  view.setUint32(off, sampleRate * 2, true); off += 4;
  view.setUint16(off, 2, true); off += 2;
  view.setUint16(off, 16, true); off += 2;
  writeStr('data');
  view.setUint32(off, len, true); off += 4;
  for (let i = 0; i < buffer.length; i++) {
    const s = Math.max(-1, Math.min(1, buffer[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return new Blob([ab], { type: 'audio/wav' });
}
function downloadBlob(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
function exportWav(){if(!state.buffer||!state.buffer.length)return toast('no audio to export');const blob=bufToWav(state.buffer,state.sampleRate);const ts=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);downloadBlob(blob,'fallaudio-'+ts+'.wav');toast('exported wav · '+(blob.size/1024).toFixed(1)+'kB')}
function exportWebm(){if(!state.rawBlob)return toast('no raw recording (record first)');const ext=(state.rawBlob.type||'audio/webm').includes('mp4')?'mp4':'webm';const ts=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);downloadBlob(state.rawBlob,'fallaudio-'+ts+'.'+ext);toast('exported '+ext)}
/* ── clips ─────────────────────────── */
function renderClips(){
  if(!state.clips.length){el.innerHTML='<div class="clips-empty">no clips yet · save the current buffer with +save</div>';return}
  el.innerHTML='';
  for(const c of state.clips){
    const d=document.createElement('div');
    d.className='clip'+(c.id===state.activeClipId?' active':'');
    d.innerHTML='<div class="cn"></div><div class="cd"></div><span class="cx" title="delete">×</span>';
    d.querySelector('.cn').textContent=c.name;
    d.querySelector('.cd').textContent=fmtDurShort(c.dur)+' · '+c.sampleRate+'Hz';
    d.addEventListener('click',e=>{if(e.target.classList.contains('cx'))return;setBuffer(c.buffer.slice(),c.sampleRate);state.activeClipId=c.id;renderClips()});
    d.querySelector('.cx').addEventListener('click',()=>{state.clips=state.clips.filter(x=>x.id!==c.id);if(state.activeClipId===c.id)state.activeClipId=null;renderClips()});
    el.appendChild(d);
  }
}
function addClip(){
  if(!state.buffer||!state.buffer.length)return toast('no buffer to save');
  const n=prompt('clip name:','clip '+(state.clips.length+1));
  if(!n)return;
  const id='c'+Date.now();
  state.clips.push({id,name:n,buffer:state.buffer.slice(),sampleRate:state.sampleRate,dur:state.buffer.length/state.sampleRate});
  state.activeClipId=id;
  renderClips();
  toast('saved clip · '+state.clips.length+' total');
}
/* ══════════════════════════════════════════════════════════════════════
   Cascade · T0/T2/T3 LLM routing
   ══════════════════════════════════════════════════════════════════════ */
const Cascade={
  async detectTier(){if(await this._probe())return'T2';const s=state.settings;if(s.anthropicKey||s.openaiKey||s.geminiKey||s.openrouterKey)return'T3';return'T0'},
  async _probe(){if(this._p!==undefined)return this._p;try{this._p=await Promise.race([fetch('http://127.0.0.1:11434/api/tags').then(r=>r.ok),new Promise(r=>setTimeout(()=>r(false),350))])}catch(e){this._p=false}return this._p},
  async generate(sys,user,maxTok){const s=state.settings,max=maxTok||1200;
    if(s.anthropicKey)try{const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':s.anthropicKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:'claude-haiku-4-5',max_tokens:max,system:sys,messages:[{role:'user',content:user}]})});const d=await r.json();return{tier:'T3·Claude',text:d?.content?.[0]?.text||''}}catch(e){}
    if(s.geminiKey)try{const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${s.geminiKey}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents:[{parts:[{text:user}]}]})});const d=await r.json();return{tier:'T3·Gemini',text:d?.candidates?.[0]?.content?.parts?.[0]?.text||''}}catch(e){}
    if(s.openaiKey)try{const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+s.openaiKey},body:JSON.stringify({model:'gpt-4o-mini',messages:[{role:'system',content:sys},{role:'user',content:user}]})});const d=await r.json();return{tier:'T3·GPT',text:d?.choices?.[0]?.message?.content||''}}catch(e){}
    if(s.openrouterKey)try{const r=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+s.openrouterKey,'HTTP-Referer':location.origin},body:JSON.stringify({model:'anthropic/claude-haiku-4-5',messages:[{role:'system',content:sys},{role:'user',content:user}]})});const d=await r.json();return{tier:'T3·OpenRouter',text:d?.choices?.[0]?.message?.content||''}}catch(e){}
    return{tier:'T0',text:null}
  }
};
/* ══════════════════════════════════════════════════════════════════════
   Ω palette · T0 keyword router + T3 NL
   ══════════════════════════════════════════════════════════════════════ */
const PALETTE_SUGGESTIONS=[
  {k:'record 30s',d:'start recording for 30 seconds, then stop'},
  {k:'normalize',d:'scale peak to -0.1 dB'},
  {k:'fade in',d:'linear fade-in over selection (or first 1s)'},
  {k:'fade out',d:'linear fade-out over selection (or last 1s)'},
  {k:'trim silence',d:'trim leading + trailing silence'},
  {k:'reverse',d:'reverse selection or whole buffer'},
  {k:'make it less harsh',d:'T3 only — apply gentle lowpass'},
  {k:'export wav',d:'download as 16-bit PCM WAV'},
];
function renderPaletteSuggestions(filter){
  const list=PALETTE_SUGGESTIONS.filter(s=>!filter||s.k.includes(filter.toLowerCase())||s.d.includes(filter.toLowerCase()));
  body.innerHTML='';
  if(!list.length){body.innerHTML='<div class="pmsg">press enter to run · T3 will parse natural language</div>';return}
  for(const s of list){
    const d=document.createElement('div');d.className='psug';
    d.innerHTML='<span class="pk"></span><span class="pd"></span>';
    d.querySelector('.pk').textContent=s.k;d.querySelector('.pd').textContent=s.d;
    body.appendChild(d);
  }
}
async function runIntent(text){
  text=(text||'').trim();
  if(!text){hidePalette();return}
  const T0=routeT0(text);
  if(T0){hidePalette();await execAction(T0);return}
  // T3 path
  const sys='You are FallAudio autopilot. Parse the user intent into ONE JSON action: {"action":"record|normalize|fadeIn|fadeOut|reverse|trimSilence|lowpass|highpass|gain|speed|exportWav","value":<optional number>}. Respond ONLY with JSON.';
  const res=await Cascade.generate(sys,text,200);
  hidePalette();await execAction(act);
}
function routeT0(t){
  t=t.toLowerCase();
  let m;
  if((m=t.match(/record\s*(\d+)\s*s/)))return{action:'record',value:parseInt(m[1])};
  if(/^record$/.test(t)||/start\s*record/.test(t))return{action:'record',value:0};
  if(/^stop$/.test(t)||/stop\s*record/.test(t))return{action:'stopRecord'};
  if(/normali[sz]e/.test(t))return{action:'normalize'};
  if(/fade\s*in/.test(t))return{action:'fadeIn'};
  if(/fade\s*out/.test(t))return{action:'fadeOut'};
  if(/reverse/.test(t))return{action:'reverse'};
  if(/trim\s*silence/.test(t))return{action:'trimSilence'};
  if(/trim/.test(t))return{action:'trim'};
  if(/silence/.test(t))return{action:'silence'};
  if(/export|download|save\s*wav/.test(t))return{action:'exportWav'};
  if((m=t.match(/lowpass\s*(\d+)/)))return{action:'lowpass',value:parseInt(m[1])};
  if((m=t.match(/highpass\s*(\d+)/)))return{action:'highpass',value:parseInt(m[1])};
  if((m=t.match(/gain\s*(-?\d+(\.\d+)?)/)))return{action:'gain',value:parseFloat(m[1])};
  if((m=t.match(/speed\s*(\d+(\.\d+)?)/)))return{action:'speed',value:parseFloat(m[1])};
  if(/less harsh|de.?harsh|softer|warmer/.test(t))return{action:'lowpass',value:6500};
  if(/podcast|voice/.test(t))return{action:'podcastPreset'};
  return null;
}
async function execAction(a){
  if(!a||!a.action)return;
  try{
    switch(a.action){
      case 'record':
        await startRecord();
        if(a.value>0)setTimeout(stopRecord,a.value*1000);
        break;
      case 'stopRecord':stopRecord();break;
      case 'normalize':opNormalize();break;
      case 'fadeIn':if(!hasSelection()&&state.buffer){state.selStart=0;state.selEnd=Math.min(state.buffer.length,state.sampleRate)}opFadeIn();break;
      case 'fadeOut':if(!hasSelection()&&state.buffer){state.selEnd=state.buffer.length;state.selStart=Math.max(0,state.buffer.length-state.sampleRate)}opFadeOut();break;
      case 'reverse':opReverse();break;
      case 'trimSilence':opTrimSilence(a.value||0.005);break;
      case 'trim':opTrim();break;
      case 'silence':opSilence();break;
      case 'exportWav':exportWav();break;
      case 'lowpass':await applyFilter('lowpass',a.value||6000,'all');toast('lowpass '+(a.value||6000)+'Hz');break;
      case 'highpass':await applyFilter('highpass',a.value||100,'all');toast('highpass '+(a.value||100)+'Hz');break;
      case 'gain':applyGainDb(a.value||0,[0,state.buffer.length]);break;
      case 'speed':await applySpeed(a.value||1,'all');break;
      case 'podcastPreset':await applyFilter('highpass',80,'all');await applyFilter('lowpass',12000,'all');opNormalize();toast('podcast preset applied');break;
      default:toast('unknown action: '+a.action);
    }
  }catch(e){toast('action failed: '+e.message)}
}
/* ══════════════════════════════════════════════════════════════════════
   wire UI
   ══════════════════════════════════════════════════════════════════════ */
function wireUI(){
  // header
  // transport
  // file input
  // ops
  // fx
  bind('rGain','vGain',v=>v.toFixed(1));
  bind('rSpeed','vSpeed',v=>v.toFixed(2));
  bind('rLow','vLow',v=>String(Math.round(v)));
  bind('rHigh','vHigh',v=>String(Math.round(v)));
  // clips
  // palette
  // settings
  // global keys
  document.addEventListener('keydown',e=>{
    if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA')return;
    if(e.code==='Space'){e.preventDefault();togglePlay()}
    else if(e.key==='Escape'){state.selStart=state.selEnd=0;render();updateInfo()}
    else if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();showPalette()}
    else if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();undo()}
    else if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();exportWav()}
  });
  // resize
}
/* ══════════════════════════════════════════════════════════════════════
   estate snippets · KONOMI · fallmesh · postMessage API
   ══════════════════════════════════════════════════════════════════════ */
try{const sig=new BroadcastChannel('fall-signal');sig.postMessage({source:'fallaudio',type:'hello',prime:PRIME,version:VERSION,ts:Date.now()});sig.addEventListener('message',e=>{const m=e.data;if(m&&m.type==='ping')sig.postMessage({source:'fallaudio',type:'pong',prime:PRIME})})}catch(e){}
  const m=e.data;if(!m||m.target!=='fallaudio'||!m.action)return;
  let r=null;
  if(m.action==='ping')r={ok:true,prime:PRIME,version:VERSION};
  else if(m.action==='startRecord'){await startRecord();r={ok:true,recording:state.recording}}
  else if(m.action==='stopRecord'){stopRecord();r={ok:true,blobType:state.rawBlob?.type||null}}
  else if(m.action==='exportWav'){exportWav();r={ok:!!state.buffer}}
  else if(m.action==='getInfo')r={ok:true,hasBuffer:!!state.buffer,sampleRate:state.sampleRate,length:state.buffer?.length||0,clips:state.clips.length};
  e.source?.postMessage({target:m.source||'*',responseTo:m.action,data:r},'*');
});
/* ══════════════════════════════════════════════════════════════════════
   boot
   ══════════════════════════════════════════════════════════════════════ */
function boot(){
  loadSettings();
  wireUI();
  sizeCanvas();
  render();
  updateInfo();
  updateTierBadge();
  renderClips();
  // tagline check
}

// Named exports for the primary API surface
export { loadConfig };
export { saveConfig };
export { $ };
export { esc };
export { aiTier };
export { renderAiChip };
export { loadWebLLM };
export { aiComplete };
export { aiCloudCall };
export { meshStart };

export { FALL_KIT_VERSION };
export { KCC_MINT_URL };
export { WEBLLM_MODELS };
export { DEFAULT_MODEL };
export { T3_PROVIDERS };
export { STATE };
export { MESH_CHANNEL };
export { STUN_SERVERS };
export { TOOLNAME };
export { W };
