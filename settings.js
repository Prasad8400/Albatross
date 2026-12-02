/* ALBATROSS — shared settings (defaults, validation, storage helpers) */
const ALB_API = typeof browser !== 'undefined' ? browser : chrome;
const ALB_KEY = 'albatross_settings';
const ALB_MEM_KEY = 'albatross_videoMemory';

const ALB_DEFAULTS = {
  enabled: true,
  // playback
  speed: 1.5, quality: '1080p', perVideoSpeed: false, speedShorts: true, speedEmbeds: true,
  loop: false, autoplayMode: 'keep', skipIntroSec: 0,
  // audio
  applyVolume: true, volume: 80, startMuted: false, perVideoVolume: false, muteOnBlur: false,
  // subtitles
  captionsMode: 'off', captionLang: '', autoSelect: false, preferManual: true,
  subStyleEnabled: false, subSize: 100, subColor: '#FFFFFF', subBgColor: '#000000',
  subBgOpacity: 75, subWindowOpacity: 0, subFont: '',
  // display
  theaterMode: 'keep', hideEndscreen: false,
  // behavior
  applyOnLoad: true, applyOnNav: true, applyOnReplace: true,
  applyShorts: true, applyVideos: true, applyLive: true, applyPlaylists: true,
  allowManual: true, pauseOnBlur: false, resumeOnFocus: false,
  // system
  debugLog: false
};

const ALB_ENUMS = {
  speed: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3],
  quality: ['auto', '144p', '240p', '360p', '480p', '720p', '1080p', '1440p', '2160p'],
  autoplayMode: ['keep', 'on', 'off'],
  captionsMode: ['keep', 'on', 'off'],
  theaterMode: ['keep', 'on', 'off'],
  captionLang: ['', 'en', 'hi', 'mr', 'es', 'fr', 'de', 'pt', 'ja', 'ko', 'ru', 'ar', 'it', 'id', 'tr', 'zh'],
  subFont: ['', 'Arial, sans-serif', 'Georgia, serif', '"Courier New", monospace', '"Comic Sans MS", cursive']
};

const ALB_LIMITS = {
  volume: [0, 100], skipIntroSec: [0, 600], subSize: [50, 250],
  subBgOpacity: [0, 100], subWindowOpacity: [0, 100]
};

/* Validate untrusted input (storage / imported JSON) against defaults. Unknown keys are dropped. */
function ALB_merge(raw) {
  const out = { ...ALB_DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const k of Object.keys(ALB_DEFAULTS)) {
    const d = ALB_DEFAULTS[k], v = raw[k];
    if (v === undefined) continue;
    if (typeof d === 'boolean') { if (typeof v === 'boolean') out[k] = v; }
    else if (ALB_ENUMS[k]) { if (ALB_ENUMS[k].includes(v)) out[k] = v; }
    else if (k === 'subColor' || k === 'subBgColor') { if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) out[k] = v; }
    else if (typeof d === 'number') {
      if (typeof v === 'number' && isFinite(v)) {
        const [lo, hi] = ALB_LIMITS[k] || [-Infinity, Infinity];
        out[k] = Math.min(hi, Math.max(lo, v));
      }
    }
  }
  return out;
}

async function ALB_load() {
  const r = await ALB_API.storage.local.get(ALB_KEY);
  return ALB_merge(r[ALB_KEY]);
}
async function ALB_save(s) {
  await ALB_API.storage.local.set({ [ALB_KEY]: ALB_merge(s) });
}
