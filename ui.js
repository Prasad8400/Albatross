/* ALBATROSS — retro control center UI (shared by popup and options page) */
(() => {
  'use strict';
  const api = ALB_API;
  const POPUP = document.body.classList.contains('popup');
  const VERSION = api.runtime.getManifest().version;
  const $app = document.getElementById('app');

  /* ----- pixel sprites ----- */
  const BL = '................';
  const LOGO = [BL, BL, BL, '.D............D.', '.DD..........DD.', '.DWD..DDDD..DWD.', 'DWWWDDWWWWDDWWWD', 'DWWWWWWDWWWWWWWD',
    '.DWWWWWOOWWWWWD.', '..DDWWWWWWWWDD..', '....DDWWWWDD....', '......DDDD......', BL, BL, BL, BL];
  const ICONS = {
    home: ['...XX...', '..XXXX..', '.XXXXXX.', 'XXXXXXXX', '.XX..XX.', '.XX..XX.', '.XX..XX.', '.XXXXXX.'],
    playback: ['XX......', 'XXXX....', 'XXXXXX..', 'XXXXXXXX', 'XXXXXX..', 'XXXX....', 'XX......', '........'],
    audio: ['...X....', '..XX..X.', 'XXXX...X', 'XXXX.X.X', 'XXXX.X.X', 'XXXX...X', '..XX..X.', '...X....'],
    subtitles: ['XXXXXXXX', 'X......X', 'X.XXXX.X', 'X......X', 'X.XX.X.X', 'X......X', 'XXXXXXXX', '........'],
    display: ['XXXXXXXX', 'X......X', 'X......X', 'X......X', 'XXXXXXXX', '...XX...', '.XXXXXX.', '........'],
    behavior: ['X..XX..X', '.XXXXXX.', '.XX..XX.', 'XXX..XXX', 'XXX..XXX', '.XX..XX.', '.XXXXXX.', 'X..XX..X'],
    system: ['..X..X..', '.XXXXXX.', 'XXX..XXX', '.X.XX.X.', '.X.XX.X.', 'XXX..XXX', '.XXXXXX.', '..X..X..']
  };
  const NS = 'http://www.w3.org/2000/svg';
  function sprite(rows, map, size) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', `0 0 ${rows[0].length} ${rows.length}`);
    s.setAttribute('width', size); s.setAttribute('height', size);
    s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('aria-hidden', 'true');
    rows.forEach((r, y) => [...r].forEach((c, x) => {
      if (!map[c]) return;
      const e = document.createElementNS(NS, 'rect');
      e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('width', 1); e.setAttribute('height', 1); e.setAttribute('fill', map[c]);
      s.append(e);
    }));
    return s;
  }

  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
    return e;
  };

  /* ----- labels / schema ----- */
  const BEST = 'BEST-EFFORT CONTROL — YOUTUBE MAY OVERRIDE';
  const LABELS = {
    quality: { auto: 'AUTO (YOUTUBE DECIDES)' },
    captionsMode: { keep: 'KEEP YOUTUBE SETTING', on: 'ENABLE BY DEFAULT', off: 'DISABLE BY DEFAULT' },
    autoplayMode: { keep: 'KEEP YOUTUBE SETTING', on: 'FORCE AUTOPLAY ON', off: 'DISABLE AUTOPLAY' },
    theaterMode: { keep: 'KEEP YOUTUBE SETTING', on: 'THEATER MODE ON', off: 'DEFAULT VIEW' },
    captionLang: { '': 'ANY / FIRST AVAILABLE', en: 'ENGLISH', hi: 'HINDI', mr: 'MARATHI', es: 'SPANISH', fr: 'FRENCH', de: 'GERMAN', pt: 'PORTUGUESE', ja: 'JAPANESE', ko: 'KOREAN', ru: 'RUSSIAN', ar: 'ARABIC', it: 'ITALIAN', id: 'INDONESIAN', tr: 'TURKISH', zh: 'CHINESE' },
    subFont: { '': 'YOUTUBE DEFAULT', 'Arial, sans-serif': 'SANS-SERIF', 'Georgia, serif': 'SERIF', '"Courier New", monospace': 'MONOSPACE', '"Comic Sans MS", cursive': 'CASUAL' }
  };
  const optLabel = (k, v) => k === 'speed' ? v + '×' : (LABELS[k] && LABELS[k][v] !== undefined) ? LABELS[k][v] : String(v);

  const T = (key, label, desc, extra) => ({ type: 'toggle', key, label, desc, ...extra });
  const SEL = (key, label, desc, extra) => ({ type: 'select', key, label, desc, ...extra });
  const RNG = (key, label, desc, min, max, unit, extra) => ({ type: 'range', key, label, desc, min, max, unit, ...extra });
  const NOTE = text => ({ type: 'note', text });

  const SCHEMA = {
    playback: [
      SEL('speed', 'DEFAULT SPEED', 'Applied to every new video you open.'),
      SEL('quality', 'VIDEO QUALITY', 'Uses the closest available quality if yours is missing.', { best: true }),
      T('perVideoSpeed', 'REMEMBER SPEED PER VIDEO', 'Saves speeds you pick manually (last 200 video IDs, local only).'),
      T('speedShorts', 'APPLY SPEED TO SHORTS', 'Use the default speed on YouTube Shorts.'),
      T('speedEmbeds', 'APPLY SPEED TO EMBEDS', 'Players served from youtube.com/embed, including on other sites.', { best: true }),
      T('loop', 'LOOP CURRENT VIDEO', 'Sets loop on the video element.'),
      SEL('autoplayMode', 'AUTOPLAY NEXT VIDEO', 'Flips YouTube\'s autoplay switch on watch pages.', { best: true }),
      { type: 'number', key: 'skipIntroSec', label: 'SKIP FIRST N SECONDS', desc: 'Jumps ahead at start of each video. 0 = OFF.', min: 0, max: 600, best: true },
      NOTE('RESUME POSITION: YouTube already resumes videos natively, so ALBATROSS does not duplicate it.')
    ],
    audio: [
      T('applyVolume', 'APPLY DEFAULT VOLUME', 'Sets the volume on every new video.'),
      RNG('volume', 'DEFAULT VOLUME', 'Player volume, 0–100%.', 0, 100, '%', { when: s => s.applyVolume }),
      T('startMuted', 'START MUTED', 'Mutes each new video.'),
      T('perVideoVolume', 'REMEMBER VOLUME PER VIDEO', 'Saves volume you set manually (local only).'),
      T('muteOnBlur', 'MUTE WHEN TAB IS HIDDEN', 'Restores the previous volume when you return.'),
      NOTE('LOUDNESS NORMALIZATION: not exposed by YouTube, so ALBATROSS does not offer it.')
    ],
    subtitles: [
      SEL('captionsMode', 'SUBTITLES BY DEFAULT', 'KEEP leaves YouTube\'s own setting untouched.', { best: true }),
      SEL('captionLang', 'PREFERRED LANGUAGE', 'Never enabled if the video lacks that language.'),
      T('autoSelect', 'FALL BACK TO FIRST TRACK', 'If preferred language is missing, pick another track.'),
      T('preferManual', 'PREFER MANUAL CAPTIONS', 'Choose human-made captions over auto-generated.'),
      T('subStyleEnabled', 'CUSTOM SUBTITLE STYLE', 'Overrides caption look with CSS.', { best: true }),
      RNG('subSize', 'FONT SIZE', 'Relative to YouTube\'s size.', 50, 250, '%', { when: s => s.subStyleEnabled }),
      { type: 'color', key: 'subColor', label: 'TEXT COLOR', when: s => s.subStyleEnabled },
      { type: 'color', key: 'subBgColor', label: 'BACKGROUND COLOR', when: s => s.subStyleEnabled },
      RNG('subBgOpacity', 'BACKGROUND OPACITY', 'Behind the text.', 0, 100, '%', { when: s => s.subStyleEnabled }),
      RNG('subWindowOpacity', 'WINDOW OPACITY', 'Box around the caption block.', 0, 100, '%', { when: s => s.subStyleEnabled }),
      SEL('subFont', 'FONT FAMILY', 'Common system fonts only.', { when: s => s.subStyleEnabled })
    ],
    display: [
      SEL('theaterMode', 'THEATER MODE', 'Toggles YouTube\'s theater button on watch pages.', { best: true }),
      T('hideEndscreen', 'HIDE END-SCREEN CARDS', 'Hides video end cards and teasers via CSS.', { best: true }),
      NOTE('PLAYER SIZE: theater mode is the only reliable size control. YouTube remembers it itself.'),
      NOTE('FULLSCREEN: browsers require a click, so ALBATROSS never forces it.'),
      NOTE('DARK THEME: set it in YouTube; no reliable extension-side switch exists.')
    ],
    behavior: [
      T('enabled', 'ALBATROSS ENABLED', 'Master switch for all automatic changes.'),
      T('applyOnLoad', 'APPLY ON PAGE LOAD', 'When YouTube is opened or reloaded.'),
      T('applyOnNav', 'APPLY ON VIDEO NAVIGATION', 'When you move to another video.'),
      T('applyOnReplace', 'APPLY ON PLAYER REPLACEMENT', 'When YouTube swaps the video element or source.'),
      T('applyShorts', 'APPLY TO SHORTS', 'Short-form vertical videos.'),
      T('applyVideos', 'APPLY TO REGULAR VIDEOS', 'Standard watch pages and embeds.'),
      T('applyLive', 'APPLY TO LIVE STREAMS', 'Where the player supports it.', { best: true }),
      T('applyPlaylists', 'APPLY TO PLAYLISTS', 'Videos opened with a playlist.'),
      T('allowManual', 'ALLOW MANUAL CHANGES UNTIL NEXT VIDEO', 'If you change speed or volume yourself, ALBATROSS stops touching it until the next video.'),
      T('pauseOnBlur', 'PAUSE WHEN TAB IS HIDDEN', 'Pauses playing video when you switch tabs.'),
      T('resumeOnFocus', 'RESUME WHEN YOU RETURN', 'Only resumes videos ALBATROSS paused.', { when: s => s.pauseOnBlur })
    ]
  };
  const SECTIONS = [['home', 'HOME'], ['playback', 'PLAYBACK'], ['audio', 'AUDIO'], ['subtitles', 'SUBTITLES'], ['display', 'DISPLAY'], ['behavior', 'BEHAVIOR'], ['system', 'SYSTEM']];
  const QL = { tiny: '144p', small: '240p', medium: '360p', large: '480p', hd720: '720p', hd1080: '1080p', hd1440: '1440p', hd2160: '2160p', hd2880: '2880p', highres: '4320p' };
  const STEP_NAMES = { speed: 'SPEED', quality: 'QUALITY', volume: 'VOLUME', captions: 'SUBTITLES', loop: 'LOOP', autoplay: 'AUTOPLAY', theater: 'THEATER', skip: 'SKIP INTRO' };

  /* ----- state ----- */
  let S = ALB_merge({}), tab = 'home', status = null, storageOk = false, bytes = null, msg = '', msgTimer = null, confirmKey = null, poll = null;

  const flash = text => { msg = text; const m = document.getElementById('msg'); if (m) m.textContent = text; clearTimeout(msgTimer); msgTimer = setTimeout(() => { msg = ''; const m2 = document.getElementById('msg'); if (m2) m2.textContent = 'READY'; }, 3500); };
  async function set(k, v, rerender = true) { S[k] = v; if (rerender) renderMain(); try { await ALB_save(S); } catch (e) { flash('SAVE FAILED'); } }
  let saveT = null;
  const setQuiet = (k, v) => { S[k] = v; clearTimeout(saveT); saveT = setTimeout(() => ALB_save(S).catch(() => flash('SAVE FAILED')), 150); };

  function activePrefs(s) {
    if (!s.enabled) return 0;
    return [true, s.quality !== 'auto', s.applyVolume, s.startMuted, s.perVideoSpeed, s.perVideoVolume, s.loop, s.autoplayMode !== 'keep',
      s.skipIntroSec > 0, s.muteOnBlur, s.captionsMode !== 'keep', s.subStyleEnabled, s.theaterMode !== 'keep', s.hideEndscreen, s.pauseOnBlur].filter(Boolean).length;
  }

  /* ----- status (from the YouTube tab) ----- */
  async function fetchStatus() {
    try {
      const tabs = await api.tabs.query({ url: ['*://www.youtube.com/*', '*://www.youtube-nocookie.com/embed/*'] });
      if (!tabs.length) return { state: 'notab' };
      tabs.sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
      for (const t of tabs.slice(0, 3)) {
        try { const r = await api.tabs.sendMessage(t.id, { type: 'albatross:getStatus' }); if (r) return { state: 'ok', tabId: t.id, ...r }; } catch (_) {}
      }
      return { state: 'nopage' };
    } catch (e) { return { state: 'error' }; }
  }
  function sysSummary() {
    if (!status) return { cls: 'warn', text: 'CHECKING' };
    if (status.state === 'notab' || status.state === 'nopage') return { cls: 'off', text: 'STANDBY' };
    if (status.state !== 'ok') return { cls: 'bad', text: 'ERROR' };
    if (!status.bridge) return { cls: 'bad', text: 'BRIDGE ERROR' };
    if (!status.info || !status.info.ok) return { cls: 'warn', text: 'NO PLAYER' };
    return { cls: 'on', text: 'READY' };
  }
  const led = cls => h('span', { class: 'led ' + cls });

  /* ----- controls ----- */
  function control(d) {
    const k = d.key;
    if (d.type === 'toggle') {
      return h('button', { class: 'tgl' + (S[k] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!S[k]), 'aria-label': d.label, onclick: () => set(k, !S[k]) }, h('span', { class: 'knob' }), h('span', { class: 'tl' }, S[k] ? 'ON' : 'OFF'));
    }
    if (d.type === 'select') {
      const sel = h('select', { class: 'sel', 'aria-label': d.label, onchange: () => set(k, ALB_ENUMS[k].find(x => String(x) === sel.value)) },
        ALB_ENUMS[k].map(v => h('option', { value: String(v), selected: v === S[k] ? 'selected' : false }, optLabel(k, v))));
      return sel;
    }
    if (d.type === 'range') {
      const val = h('span', { class: 'rv' }, S[k] + d.unit);
      const r = h('input', { type: 'range', class: 'rng', min: d.min, max: d.max, step: 1, value: S[k], 'aria-label': d.label,
        oninput: () => { val.textContent = r.value + d.unit; setQuiet(k, Number(r.value)); } });
      return h('div', { class: 'rwrap' }, r, val);
    }
    if (d.type === 'color') {
      const c = h('input', { type: 'color', class: 'color', value: S[k], 'aria-label': d.label, onchange: () => set(k, c.value.toUpperCase(), false) });
      return c;
    }
    if (d.type === 'number') {
      const n = h('input', { type: 'number', class: 'num', min: d.min, max: d.max, value: S[k], 'aria-label': d.label,
        onchange: () => { const v = Math.min(d.max, Math.max(d.min, Math.round(Number(n.value) || 0))); n.value = v; set(k, v, false); } });
      return n;
    }
  }
  function row(d) {
    if (d.type === 'note') return h('div', { class: 'note' }, d.text);
    const dim = d.when && !d.when(S);
    return h('div', { class: 'row' + (dim ? ' dim' : '') },
      h('div', { class: 'rl' }, h('div', { class: 'rt' }, d.label), d.desc && h('div', { class: 'rd' }, d.desc), d.best && h('div', { class: 'rb' }, BEST)),
      h('div', { class: 'rc' }, control(d)));
  }
  const win = (title, ...body) => h('section', { class: 'win' }, h('div', { class: 'wtitle' }, h('span', {}, title), h('span', { class: 'dots' })), h('div', { class: 'wbody' }, body));

  /* ----- views ----- */
  function homeView() {
    const st = status, ok = st && st.state === 'ok', info = ok ? st.info : null, player = !!(info && info.ok);
    const line = (on, text, cls) => h('div', { class: 'sline' }, led(on ? 'on' : cls || 'off'), text);
    const stat = (k, v) => h('div', { class: 'stat' }, h('span', { class: 'k' }, k), h('span', { class: 'v' }, v));
    const res = player ? (st.height ? st.height + 'p' : (QL[info.quality] || '—')) : '—';
    const vol = player ? (info.muted ? 'MUTED (' + info.volume + '%)' : info.volume + '%') : '—';
    const subs = player ? (info.captions ? 'ON (' + (info.captionLang || '?').toUpperCase() + ')' : 'OFF') : '—';
    const results = ok ? Object.entries(st.results || {}) : [];
    return h('div', {},
      h('section', { class: 'win beige' }, h('div', { class: 'wtitle' }, h('span', {}, 'SYSTEM STATUS'), h('span', { class: 'dots' })),
        h('div', { class: 'wbody' },
          line(true, 'SYSTEM ONLINE'),
          line(storageOk, storageOk ? 'PREFERENCES LOADED' : 'PREFERENCES NOT LOADED', 'bad'),
          line(player, player ? 'VIDEO PLAYER DETECTED' : ok ? (st.bridge ? 'PLAYER NOT FOUND ON THIS PAGE' : 'PAGE BRIDGE NOT RESPONDING') : 'NO YOUTUBE TAB FOUND', player ? 'on' : 'warn'),
          h('div', { class: 'stats' },
            stat('VIDEO', player ? (info.title || '—') : '—'), stat('SPEED', player ? info.rate + '×' : '—'), stat('RESOLUTION', res), stat('VOLUME', vol),
            stat('SUBTITLES', subs), stat('ACTIVE PREFERENCES', String(activePrefs(S))), stat('PAGE TYPE', ok ? st.page.toUpperCase() + (info && info.isLive ? ' / LIVE' : '') : '—')))),
      win('QUICK CONTROLS',
        row(SCHEMA.behavior[0]), row(SCHEMA.playback[0]), row(SCHEMA.audio[1]),
        h('div', { class: 'btns' },
          h('button', { class: 'btn', disabled: ok ? false : 'disabled', onclick: async () => { try { await api.tabs.sendMessage(st.tabId, { type: 'albatross:applyNow' }); flash('APPLYING SETTINGS...'); setTimeout(refreshStatus, 1500); } catch (_) { flash('NO YOUTUBE TAB'); } } }, 'APPLY NOW'),
          POPUP && h('button', { class: 'btn alt', onclick: () => { api.runtime.openOptionsPage(); window.close(); } }, 'OPEN FULL VIEW'))),
      ok && win('LAST APPLY REPORT',
        st.skipped ? h('div', { class: 'note' }, 'SKIPPED: ' + st.skipped) : null,
        results.length ? h('div', { class: 'report' }, results.map(([n, r]) => h('div', { class: 'chip ' + r.s }, h('b', {}, STEP_NAMES[n] || n.toUpperCase()), h('span', {}, ({ ok: 'OK', pending: 'WAIT', na: 'N/A', fail: 'FAIL' })[r.s] + (r.note ? ' · ' + r.note : '')))) )
          : h('div', { class: 'note' }, st.skipped ? '' : 'NOTHING APPLIED YET. THE REPORT SHOWS ONLY WHAT WAS CHECKED.')));
  }

  function systemView() {
    const ok = status && status.state === 'ok';
    const kv = (k, v) => h('div', { class: 'row' }, h('div', { class: 'rl' }, h('div', { class: 'rt' }, k)), h('div', { class: 'rc val' }, v));
    const confirmBtn = (id, label, action, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: async () => {
      if (confirmKey !== id) { confirmKey = id; renderMain(); setTimeout(() => { if (confirmKey === id) { confirmKey = null; renderMain(); } }, 4000); return; }
      confirmKey = null; await action(); renderMain();
    } }, confirmKey === id ? 'CLICK AGAIN TO CONFIRM' : label);
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden', onchange: async () => {
      const f = fileIn.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!data || data.app !== 'ALBATROSS' || typeof data.settings !== 'object') throw new Error('bad');
        S = ALB_merge(data.settings); await ALB_save(S); flash('IMPORT OK'); render();
      } catch (_) { flash('IMPORT FAILED — NOT AN ALBATROSS FILE'); }
    } });
    return h('div', {},
      win('SYSTEM INFO',
        kv('EXTENSION VERSION', VERSION),
        kv('STORAGE STATUS', storageOk ? 'OK — ' + (bytes === null ? 'LOCAL' : bytes + ' BYTES') : 'ERROR'),
        kv('PLAYER DETECTION', ok ? (status.info && status.info.ok ? 'PLAYER DETECTED' : 'NO PLAYER ON PAGE') : 'NO YOUTUBE TAB'),
        row(SCHEMA_DEBUG)),
      win('PREFERENCES',
        h('div', { class: 'note' }, 'Export contains settings only. No browsing or video history.'),
        h('div', { class: 'btns' },
          POPUP ? h('button', { class: 'btn alt', onclick: () => { api.runtime.openOptionsPage(); window.close(); } }, 'OPEN FULL VIEW FOR IMPORT / EXPORT')
            : [h('button', { class: 'btn', onclick: exportJson }, 'EXPORT JSON'), h('button', { class: 'btn', onclick: () => fileIn.click() }, 'IMPORT JSON'), fileIn],
          confirmBtn('clearmem', 'CLEAR VIDEO MEMORY', async () => { await api.storage.local.remove(ALB_MEM_KEY); flash('VIDEO MEMORY CLEARED'); }, 'alt'),
          confirmBtn('reset', 'RESET ALL / FACTORY DEFAULTS', async () => { S = ALB_merge({}); await ALB_save(S); flash('FACTORY DEFAULTS RESTORED'); }, 'warn'))),
      h('section', { class: 'win beige' }, h('div', { class: 'wtitle' }, h('span', {}, 'ABOUT ALBATROSS'), h('span', { class: 'dots' })),
        h('div', { class: 'wbody about' },
          h('p', {}, 'ALBATROSS v' + VERSION + ' — Retro YouTube Control Center.'),
          h('p', {}, 'Runs only on youtube.com. Settings live in browser.storage.local. No server, account, analytics or telemetry.'),
          h('p', {}, 'Stores: your settings, plus (only if you enable per-video memory) up to 200 video IDs with a speed/volume. Both stay on this device.'),
          h('p', {}, 'YouTube changes its player often; features marked BEST-EFFORT may stop working or be overridden.'))));
  }
  const SCHEMA_DEBUG = T('debugLog', 'DEBUG LOGGING', 'Logs ALBATROSS activity to the page console.');

  async function exportJson() {
    const blob = new Blob([JSON.stringify({ app: 'ALBATROSS', version: VERSION, exported: new Date().toISOString(), settings: S }, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'albatross-settings.json' });
    document.body.append(a); a.click(); a.remove(); flash('EXPORTED');
  }

  function sectionView() {
    if (tab === 'home') return homeView();
    if (tab === 'system') return systemView();
    const names = Object.fromEntries(SECTIONS);
    return win(names[tab] + ' SETTINGS', SCHEMA[tab].map(row));
  }

  /* ----- shell ----- */
  function shell() {
    const sum = sysSummary();
    return h('div', { class: 'window crt' },
      h('div', { class: 'titlebar' }, h('span', { class: 'tt' }, 'ALBATROSS.EXE'),
        h('span', { class: 'wbtns' }, h('span', { class: 'wb' }, '_'), h('span', { class: 'wb' }, '+'), h('button', { class: 'wb x', 'aria-label': 'Close', onclick: () => POPUP && window.close() }, 'X'))),
      h('div', { class: 'header' },
        h('div', { class: 'logo' }, sprite(LOGO, { D: '#159D9B', W: '#F5E7C6', O: '#F47732' }, 56)),
        h('div', { class: 'brand' }, h('h1', {}, 'ALBATROSS'), h('p', {}, 'RETRO YOUTUBE CONTROL CENTER')),
        h('div', { class: 'sys ' + sum.cls, id: 'sys' }, led(sum.cls), h('span', {}, 'YOUTUBE SYSTEM: ' + sum.text))),
      h('div', { class: 'body' },
        h('nav', { class: 'nav', 'aria-label': 'Sections' }, SECTIONS.map(([id, name]) =>
          h('button', { class: 'navbtn' + (id === tab ? ' active' : ''), onclick: () => { tab = id; confirmKey = null; render(); } }, sprite(ICONS[id], { X: 'currentColor' }, 16), h('span', {}, name)))),
        h('main', { class: 'main', id: 'main' })),
      h('div', { class: 'statusbar' }, h('span', { id: 'msg' }, msg || 'READY'), h('span', {}, 'LOCAL ONLY · V' + VERSION)));
  }
  function renderMain() {
    const m = document.getElementById('main'); if (!m) return;
    const top = m.scrollTop;
    m.replaceChildren(sectionView());
    m.scrollTop = top;
  }
  function render() { $app.replaceChildren(shell()); renderMain(); }
  function updateHeader() {
    const s = document.getElementById('sys'); if (!s) return;
    const sum = sysSummary();
    s.className = 'sys ' + sum.cls; s.replaceChildren(led(sum.cls), h('span', {}, 'YOUTUBE SYSTEM: ' + sum.text));
  }
  async function refreshStatus() {
    const prev = JSON.stringify(status);
    status = await fetchStatus();
    updateHeader();
    if (prev === JSON.stringify(status)) return;
    const ae = document.activeElement, interacting = ae && ae.closest && ae.closest('#main') && /^(SELECT|INPUT)$/.test(ae.tagName);
    if ((tab === 'home' || tab === 'system') && !interacting) renderMain();
  }

  /* ----- init ----- */
  (async () => {
    try { S = await ALB_load(); storageOk = true; bytes = await api.storage.local.getBytesInUse(null).catch(() => null); } catch (_) { storageOk = false; }
    render();
    refreshStatus();
    poll = setInterval(refreshStatus, 2500);
    window.addEventListener('unload', () => clearInterval(poll));
    api.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local' || !ch[ALB_KEY]) return;
      const n = ALB_merge(ch[ALB_KEY].newValue);
      if (JSON.stringify(n) !== JSON.stringify(S)) { S = n; renderMain(); }
    });
  })();
})();
