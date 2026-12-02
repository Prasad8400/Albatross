/* ALBATROSS — page-world bridge (runs in YouTube's own JS context).
   Talks to the YouTube player API (best-effort, undocumented) and answers
   JSON messages from content.js. It never changes anything on its own. */
(() => {
  'use strict';
  if (window.__albatrossBridge) return;
  window.__albatrossBridge = true;

  const Q_ORDER = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  const Q_MAP = { '144p': 'tiny', '240p': 'small', '360p': 'medium', '480p': 'large', '720p': 'hd720', '1080p': 'hd1080', '1440p': 'hd1440', '2160p': 'hd2160' };

  const player = () => document.getElementById('movie_player') || document.querySelector('.html5-video-player');
  const fn = (p, name, ...a) => { try { return typeof p[name] === 'function' ? p[name](...a) : undefined; } catch (e) { return undefined; } };

  const cmds = {
    info() {
      const p = player();
      if (!p) return { ok: false, reason: 'no-player' };
      const d = fn(p, 'getVideoData') || {};
      const tr = fn(p, 'getOption', 'captions', 'track');
      return {
        ok: true, videoId: d.video_id || '', title: d.title || '', isLive: !!d.isLive,
        quality: fn(p, 'getPlaybackQuality'), rate: fn(p, 'getPlaybackRate'),
        volume: fn(p, 'getVolume'), muted: !!fn(p, 'isMuted'),
        captions: !!(tr && tr.languageCode), captionLang: (tr && tr.languageCode) || '',
        ad: p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting')
      };
    },
    setRate({ rate }) {
      const p = player(); if (!p) return { ok: false, reason: 'no-player' };
      fn(p, 'setPlaybackRate', rate);
      const cur = fn(p, 'getPlaybackRate');
      return { ok: true, rate: cur, verified: typeof cur === 'number' && Math.abs(cur - rate) < 0.01 };
    },
    setQuality({ label }) {
      const p = player(); if (!p) return { ok: false, reason: 'no-player' };
      const want = Q_MAP[label];
      if (!want) return { ok: true, skipped: true };
      const levels = (fn(p, 'getAvailableQualityLevels') || []).filter(q => Q_ORDER.includes(q));
      if (!levels.length) return { ok: false, reason: 'levels-unavailable' };
      let target = levels.includes(want) ? want : null;
      if (!target) {
        const wi = Q_ORDER.indexOf(want);
        // closest lower quality first, else closest higher
        target = levels.filter(q => Q_ORDER.indexOf(q) > wi).sort((a, b) => Q_ORDER.indexOf(a) - Q_ORDER.indexOf(b))[0] ||
                 levels.filter(q => Q_ORDER.indexOf(q) < wi).sort((a, b) => Q_ORDER.indexOf(b) - Q_ORDER.indexOf(a))[0];
      }
      fn(p, 'setPlaybackQualityRange', target, target);
      fn(p, 'setPlaybackQuality', target);
      return { ok: true, target };
    },
    setVolume({ volume, mute }) {
      const p = player(); if (!p) return { ok: false, reason: 'no-player' };
      if (typeof volume === 'number') fn(p, 'setVolume', Math.round(volume));
      if (mute === true) fn(p, 'mute'); else if (mute === false) fn(p, 'unMute');
      return { ok: true, volume: fn(p, 'getVolume'), muted: !!fn(p, 'isMuted') };
    },
    captions({ mode, lang, preferManual, autoSelect }) {
      const p = player(); if (!p) return { ok: false, reason: 'no-player' };
      if (mode === 'off') {
        fn(p, 'unloadModule', 'captions');
        const cur = fn(p, 'getOption', 'captions', 'track');
        return { ok: true, verified: !(cur && cur.languageCode) };
      }
      if (mode !== 'on') return { ok: true, skipped: true };
      fn(p, 'loadModule', 'captions');
      const tracks = fn(p, 'getOption', 'captions', 'tracklist') || [];
      if (!tracks.length) return { ok: false, reason: 'no-tracks-yet' };
      const isAuto = t => t.kind === 'asr';
      const base = c => String(c || '').split('-')[0];
      let pool = tracks;
      if (lang) {
        pool = tracks.filter(t => base(t.languageCode) === base(lang));
        if (!pool.length) {
          if (!autoSelect) return { ok: true, unavailable: true, reason: 'language-unavailable' };
          pool = tracks;
        }
      }
      const t = (preferManual && pool.find(x => !isAuto(x))) || pool[0];
      fn(p, 'setOption', 'captions', 'track', t);
      const cur = fn(p, 'getOption', 'captions', 'track');
      return { ok: true, lang: t.languageCode, auto: isAuto(t), verified: !!(cur && cur.languageCode === t.languageCode) };
    }
  };

  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || d.source !== 'ALBATROSS_CS') return;
    let args = {};
    try { args = JSON.parse(d.args || '{}'); } catch (_) {}
    let result;
    try { result = cmds[d.cmd] ? cmds[d.cmd](args) : { ok: false, reason: 'unknown-command' }; }
    catch (err) { result = { ok: false, reason: 'exception' }; }
    window.postMessage({ source: 'ALBATROSS_PAGE', id: d.id, result: JSON.stringify(result) }, location.origin);
  });
})();
