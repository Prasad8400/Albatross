/* ALBATROSS — content script (isolated world). Orchestrates applying settings.
   Event-driven: yt-navigate-finish + capture-phase media events. No polling loops,
   no MutationObserver; one bounded retry timer. Listeners are registered once. */
(() => {
  'use strict';
  const isEmbed = location.pathname.startsWith('/embed/');
  if (window.top !== window && !isEmbed) return;
  if (window.__albatrossCS) return;
  window.__albatrossCS = true;

  const api = ALB_API;
  const RANK = { replace: 0, load: 1, nav: 2, settings: 3 };
  const MAX_TRIES = 10, MAX_AD_WAIT = 60, MAX_NOPLAYER = 12;
  const STEP_ORDER = ['speed', 'quality', 'volume', 'captions', 'loop', 'autoplay', 'theater', 'skip'];

  let S = ALB_merge({}), mem = {}, state = null;
  let timer = null, pending = null, busy = false, again = false;
  let selfUntil = 0, adWait = 0, noPlayer = 0, adSeen = false, loopByUs = false;
  let everApplied = false, firstNavSeen = false, navAt = 0, bridgeOk = true;
  const blur = { muted: false, paused: false, prevVol: null };
  const log = (...a) => { if (S.debugLog) console.log('[ALBATROSS]', ...a); };

  /* ---------- page bridge ---------- */
  let seq = 0; const waiters = new Map();
  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || d.source !== 'ALBATROSS_PAGE') return;
    const w = waiters.get(d.id); if (!w) return;
    waiters.delete(d.id); clearTimeout(w.t);
    try { w.res(JSON.parse(d.result)); } catch (_) { w.res({ ok: false, reason: 'bad-response' }); }
  });
  function call(cmd, args) {
    return new Promise(res => {
      const id = ++seq;
      const t = setTimeout(() => { waiters.delete(id); res({ ok: false, reason: 'timeout' }); }, 1500);
      waiters.set(id, { res, t });
      window.postMessage({ source: 'ALBATROSS_CS', id, cmd, args: JSON.stringify(args || {}) }, location.origin);
    });
  }

  /* ---------- helpers ---------- */
  const pageType = () => location.pathname.startsWith('/shorts/') ? 'shorts' : isEmbed ? 'embed' : 'video';
  const inPlaylist = () => new URLSearchParams(location.search).has('list');
  const mainVideo = () => document.querySelector('#movie_player video, .html5-video-player video') || document.querySelector('video');
  const isMain = el => el instanceof HTMLVideoElement && !!el.closest('.html5-video-player');
  const adShowing = () => !!document.querySelector('.html5-video-player.ad-showing, .html5-video-player.ad-interrupting');
  const NA = note => ({ s: 'na', note });

  async function saveMem(id, patch) {
    try {
      const r = await api.storage.local.get(ALB_MEM_KEY);
      mem = r[ALB_MEM_KEY] || {};
      mem[id] = { ...(mem[id] || {}), ...patch, t: Date.now() };
      const ids = Object.keys(mem);
      if (ids.length > 200) ids.sort((a, b) => mem[a].t - mem[b].t).slice(0, ids.length - 200).forEach(k => delete mem[k]);
      await api.storage.local.set({ [ALB_MEM_KEY]: mem });
    } catch (_) {}
  }

  /* ---------- CSS (end screens, subtitle style) ---------- */
  const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
  function buildCss() {
    let c = '';
    if (S.enabled && S.hideEndscreen) c += '.ytp-ce-element,.ytp-endscreen-content,.ytp-cards-teaser{display:none!important}\n';
    if (S.enabled && S.subStyleEnabled) {
      c += `.ytp-caption-segment{color:${S.subColor}!important;background-color:${rgba(S.subBgColor, S.subBgOpacity / 100)}!important;zoom:${S.subSize / 100}!important;${S.subFont ? `font-family:${S.subFont}!important;` : ''}}\n`;
      c += `.caption-window{background-color:rgba(8,8,8,${S.subWindowOpacity / 100})!important}\n`;
    }
    return c;
  }
  function injectCss() {
    let el = document.getElementById('albatross-style');
    if (!el) { el = document.createElement('style'); el.id = 'albatross-style'; (document.head || document.documentElement).appendChild(el); }
    el.textContent = buildCss();
  }

  /* ---------- apply pipeline ---------- */
  function classify(reason) {
    if (reason === 'settings') return reason;
    if (Date.now() - navAt < 5000) return 'nav';
    if (!everApplied) return 'load';
    return 'replace';
  }
  const newState = (key, reason) => ({ key, reason: classify(reason), attempts: 0, res: {}, manual: { speed: false, volume: false }, reapply: { speed: 0, volume: 0 }, done: false, skipped: null });

  const STEPS = {
    async speed(info, type) {
      if (type === 'shorts' && !S.speedShorts) return NA('SHORTS DISABLED');
      if (type === 'embed' && !S.speedEmbeds) return NA('EMBEDS DISABLED');
      if (S.allowManual && state.manual.speed) return NA('MANUAL OVERRIDE');
      const t = (S.perVideoSpeed && mem[state.key] && mem[state.key].rate) || S.speed;
      selfUntil = Date.now() + 1000;
      const r = await call('setRate', { rate: t });
      return r.ok && r.verified ? { s: 'ok', note: t + '×' } : { s: 'pending', note: 'UNCONFIRMED' };
    },
    async quality() {
      if (S.quality === 'auto') return NA('AUTO — YOUTUBE DECIDES');
      const r = await call('setQuality', { label: S.quality });
      if (!r.ok) return { s: 'pending', note: 'LEVELS NOT READY', fin: { s: 'fail', note: 'QUALITY LEVELS UNAVAILABLE' } };
      const i2 = await call('info');
      if (i2.ok && i2.quality === r.target) return { s: 'ok', note: r.target.toUpperCase() };
      return { s: 'pending', note: 'UNCONFIRMED', fin: { s: 'fail', note: 'REQUESTED ' + r.target.toUpperCase() + ' — NOT CONFIRMED' } };
    },
    async volume() {
      if (!S.applyVolume && !S.startMuted) return NA('DISABLED');
      if (S.allowManual && state.manual.volume) return NA('MANUAL OVERRIDE');
      const m = S.perVideoVolume && mem[state.key];
      const vol = S.applyVolume ? (m && typeof m.vol === 'number' ? m.vol : S.volume) : undefined;
      const mute = S.startMuted ? true : (S.applyVolume ? false : undefined);
      selfUntil = Date.now() + 1000;
      const r = await call('setVolume', { volume: vol, mute });
      const okV = vol === undefined || r.volume === vol, okM = mute === undefined || r.muted === mute;
      return r.ok && okV && okM ? { s: 'ok', note: mute ? 'MUTED' : vol + '%' } : { s: 'pending', note: 'UNCONFIRMED' };
    },
    async captions() {
      if (S.captionsMode === 'keep') return NA('KEEPING YOUTUBE SETTING');
      const r = await call('captions', { mode: S.captionsMode, lang: S.captionLang, preferManual: S.preferManual, autoSelect: S.autoSelect });
      if (r.ok && r.skipped) return NA('—');
      if (r.ok && r.unavailable) return NA('LANGUAGE UNAVAILABLE — UNCHANGED');
      if (r.ok && r.verified) return { s: 'ok', note: r.lang ? r.lang.toUpperCase() + (r.auto ? ' (AUTO)' : '') : 'OFF' };
      return { s: 'pending', note: 'WAITING', fin: NA('NO CAPTION TRACKS CONFIRMED') };
    },
    async loop() {
      const v = mainVideo();
      if (!v) return { s: 'pending', note: 'NO VIDEO' };
      if (S.loop) { v.loop = true; loopByUs = true; return { s: 'ok', note: 'LOOP ON' }; }
      if (loopByUs) { v.loop = false; loopByUs = false; return { s: 'ok', note: 'LOOP OFF' }; }
      return NA('OFF');
    },
    async autoplay(info, type) {
      if (S.autoplayMode === 'keep' || type !== 'video') return NA(S.autoplayMode === 'keep' ? 'KEEPING YOUTUBE SETTING' : 'WATCH PAGES ONLY');
      const b = document.querySelector('.ytp-autonav-toggle-button');
      if (!b) return { s: 'pending', note: 'WAITING', fin: NA('AUTOPLAY TOGGLE NOT FOUND') };
      const want = S.autoplayMode === 'on', on = b.getAttribute('aria-checked') === 'true';
      if (on === want) return { s: 'ok', note: want ? 'ON' : 'OFF' };
      const fin = { s: 'fail', note: 'TOGGLE NOT CONFIRMED' };
      if (state.autoClicked) return { s: 'pending', note: 'UNCONFIRMED', fin };
      state.autoClicked = true; b.click();
      return { s: 'pending', note: 'CLICKED', fin };
    },
    async theater(info, type) {
      if (S.theaterMode === 'keep' || type !== 'video') return NA(S.theaterMode === 'keep' ? 'KEEPING YOUTUBE SETTING' : 'WATCH PAGES ONLY');
      if (document.fullscreenElement) return NA('FULLSCREEN ACTIVE');
      const f = document.querySelector('ytd-watch-flexy'), btn = document.querySelector('.ytp-size-button');
      if (!f || !btn) return { s: 'pending', note: 'WAITING', fin: NA('THEATER CONTROL NOT FOUND') };
      const want = S.theaterMode === 'on', on = f.hasAttribute('theater');
      if (on === want) return { s: 'ok', note: want ? 'THEATER' : 'DEFAULT' };
      const fin = { s: 'fail', note: 'NOT CONFIRMED' };
      if (state.theaterClicked) return { s: 'pending', note: 'UNCONFIRMED', fin };
      state.theaterClicked = true; btn.click();
      return { s: 'pending', note: 'CLICKED', fin };
    },
    async skip(info, type, live) {
      if (!(S.skipIntroSec > 0) || live || type === 'shorts') return NA('OFF');
      const v = mainVideo();
      if (!v || !isFinite(v.duration) || v.duration <= S.skipIntroSec + 5) return { s: 'pending', note: 'WAITING', fin: NA('VIDEO NOT READY / TOO SHORT') };
      if (v.currentTime < S.skipIntroSec) v.currentTime = S.skipIntroSec;
      return { s: 'ok', note: S.skipIntroSec + 's' };
    }
  };

  function schedule(reason, delay = 250) {
    if (RANK[reason] > (pending === null ? -1 : RANK[pending])) pending = reason;
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  }
  async function run() {
    timer = null;
    if (busy) { again = true; return; }
    busy = true;
    const reason = pending || 'replace'; pending = null;
    try { await ready; await applyAll(reason); } catch (e) { log('error', e); }
    busy = false;
    if (again) { again = false; schedule(reason, 250); }
  }

  async function applyAll(reason) {
    if (!S.enabled) return;
    const info = await call('info');
    bridgeOk = info.reason !== 'timeout';
    if (!info.ok || !info.videoId) { if (++noPlayer <= MAX_NOPLAYER) schedule(reason, 800); return; }
    noPlayer = 0;
    if (info.ad) { adSeen = true; if (++adWait <= MAX_AD_WAIT) schedule(reason, 1000); return; }
    adWait = 0;
    if (!state || state.key !== info.videoId) { state = newState(info.videoId, reason); everApplied = true; adSeen = false; }
    else if (adSeen) { adSeen = false; state.res = {}; state.attempts = 0; state.done = false; }
    if (state.done) return;

    const type = pageType(), live = !!info.isLive;
    const typeOk = type === 'shorts' ? S.applyShorts : live ? S.applyLive : S.applyVideos;
    const plOk = type === 'shorts' || !inPlaylist() || S.applyPlaylists;
    const trigOk = { load: S.applyOnLoad, nav: S.applyOnNav, replace: S.applyOnReplace, settings: true }[state.reason];
    if (!(typeOk && plOk && trigOk)) {
      state.done = true;
      state.skipped = !typeOk ? 'PAGE TYPE DISABLED IN BEHAVIOR' : !plOk ? 'PLAYLISTS DISABLED' : 'TRIGGER DISABLED (' + state.reason.toUpperCase() + ')';
      return;
    }

    let pendingAny = false;
    for (const name of STEP_ORDER) {
      const cur = state.res[name];
      if (cur && cur.s !== 'pending') continue;
      let r;
      try { r = await STEPS[name](info, type, live); } catch (e) { r = { s: 'fail', note: 'ERROR' }; log(name, e); }
      if (r.s === 'pending') {
        if (state.attempts + 1 >= MAX_TRIES) r = r.fin || { s: 'fail', note: 'NOT CONFIRMED — YOUTUBE MAY OVERRIDE' };
        else pendingAny = true;
      }
      state.res[name] = r;
    }
    state.attempts++;
    log('apply', state.key, state.reason, state.res);
    if (pendingAny) schedule(reason, 650); else state.done = true;
  }

  /* ---------- events ---------- */
  document.addEventListener('yt-navigate-finish', () => {
    if (!firstNavSeen) { firstNavSeen = true; return; } // first one is the initial page load
    navAt = Date.now(); schedule('nav');
  });
  document.addEventListener('loadedmetadata', e => { if (S.enabled && isMain(e.target)) schedule('replace'); }, true);

  // Who changed it? Real (trusted) user input just before the change = the user. Otherwise = YouTube/page.
  // User change -> respected until the next video. YouTube change -> re-applied (max 3x per video, never during ads).
  let lastInput = 0;
  ['keydown', 'pointerdown', 'wheel', 'touchstart'].forEach(ev =>
    document.addEventListener(ev, e => { if (e.isTrusted) lastInput = Date.now(); }, true));
  const byUser = () => Date.now() - lastInput < 1200;

  function onChange(kind, v) {
    if (!state || !isMain(v) || Date.now() < selfUntil || adShowing()) return;
    if (!state.res[kind] || state.res[kind].s !== 'ok') return; // ignore YouTube's own startup changes before we applied
    if (byUser() && S.allowManual) {
      state.manual[kind] = true;
      if (kind === 'speed' && S.perVideoSpeed) saveMem(state.key, { rate: v.playbackRate });
      if (kind === 'volume' && S.perVideoVolume && !v.muted) saveMem(state.key, { vol: Math.round(v.volume * 100) });
      log('user changed', kind, '— respecting it until next video');
      return;
    }
    if (state.reapply[kind] >= 3) { log('YouTube keeps changing', kind, '— giving up for this video'); return; }
    state.reapply[kind]++;
    log('YouTube changed', kind, '— re-applying (' + state.reapply[kind] + '/3)');
    delete state.res[kind]; state.done = false; state.attempts = 0;
    schedule(state.reason, 400);
  }
  document.addEventListener('ratechange', e => onChange('speed', e.target), true);
  document.addEventListener('volumechange', e => onChange('volume', e.target), true);

  document.addEventListener('visibilitychange', async () => {
    if (!S.enabled) return;
    const v = mainVideo();
    if (document.hidden) {
      if (S.muteOnBlur) {
        const i = await call('info');
        if (i.ok && !i.muted) { blur.prevVol = i.volume; selfUntil = Date.now() + 1000; await call('setVolume', { mute: true }); blur.muted = true; }
      }
      if (S.pauseOnBlur && v && !v.paused && !adShowing()) { v.pause(); blur.paused = true; }
    } else {
      if (blur.muted) { selfUntil = Date.now() + 1000; await call('setVolume', { volume: blur.prevVol, mute: false }); blur.muted = false; }
      if (blur.paused && S.resumeOnFocus && v) v.play().catch(() => {});
      blur.paused = false;
    }
  });

  api.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch[ALB_MEM_KEY]) mem = ch[ALB_MEM_KEY].newValue || {};
    if (ch[ALB_KEY]) { S = ALB_merge(ch[ALB_KEY].newValue); injectCss(); state = null; schedule('settings', 100); }
  });

  api.runtime.onMessage.addListener(msg => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'albatross:applyNow') { state = null; schedule('settings', 0); return Promise.resolve({ ok: true }); }
    if (msg.type === 'albatross:getStatus') {
      return (async () => {
        const info = await call('info');
        const v = mainVideo();
        return {
          ok: true, page: pageType(), enabled: S.enabled, bridge: info.reason !== 'timeout', info,
          height: v ? v.videoHeight : 0, results: state ? state.res : {}, skipped: state ? state.skipped : null,
          done: state ? state.done : false
        };
      })();
    }
  });

  const ready = (async () => {
    try { S = await ALB_load(); const r = await api.storage.local.get(ALB_MEM_KEY); mem = r[ALB_MEM_KEY] || {}; } catch (_) {}
    injectCss();
    schedule('load', 300);
  })();
})();
