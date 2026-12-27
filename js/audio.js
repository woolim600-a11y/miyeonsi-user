/* ============================================================
   팔레트 : 미연시 — v6 Web Audio BGM · SFX (외부 파일 의존 0)
   - 첫 사용자 클릭/탭/키 입력에서 AudioContext unlock (자동재생 차단 대응)
   - 무드별 부드러운 로파이 일렉트릭 피아노 코드 루프
       · day     (아침·낮·벚꽃)      : Cmaj7 / Fmaj7 아르페지오
       · evening (노을·편의점)       : Dm7 / G7
       · night   (밤·라디오부스·비)  : Am7 / Em7
   - 가벼운 SFX: advance(페이지 틱) · hover · choice(차임) · affup(상승 화음)
                 · hidden(은은한 코드) · ending(마무리 코드)
   - BGM ON/OFF · SFX ON/OFF 상태는 localStorage('miyeonsi.audio.v1')에 유지
   ============================================================ */

const STORAGE_KEY = 'miyeonsi.audio.v1';
const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);

const state = { bgm: true, sfx: true, bgmVol: 80, sfxVol: 80, muted: false };
function clampVol(v, dflt = 80) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(0, Math.min(100, Math.round(n)));
}
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && typeof saved === 'object') {
    if (typeof saved.bgm === 'boolean') state.bgm = saved.bgm;
    if (typeof saved.sfx === 'boolean') state.sfx = saved.sfx;
    if (typeof saved.bgmVol === 'number') state.bgmVol = clampVol(saved.bgmVol);
    if (typeof saved.sfxVol === 'number') state.sfxVol = clampVol(saved.sfxVol);
    if (typeof saved.muted === 'boolean') state.muted = saved.muted;
  }
} catch { /* 저장값 없음/손상 무시 */ }

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ bgm: state.bgm, sfx: state.sfx, bgmVol: state.bgmVol, sfxVol: state.sfxVol, muted: state.muted })); } catch { /* noop */ }
}

/* ---------- 무드별 코드 루프 정의 ---------- */
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = {
  Cmaj7: [48, 60, 64, 67, 71],   // C3 · C4 E4 G4 B4
  Fmaj7: [53, 60, 65, 69, 72],   // F3 · C4 F4 A4 C5
  Dm7:   [50, 62, 65, 69, 72],   // D3 · D4 F4 A4 C5
  G7:    [55, 62, 65, 67, 71],   // G3 · D4 F4 G4 B4
  Am7:   [45, 57, 60, 64, 67],   // A2 · A3 C4 E4 G4
  Em7:   [52, 59, 64, 67, 71],   // E3 · B3 E4 G4 B4
};
const KINDS = {
  day:     { stepDur: 0.54, chords: ['Cmaj7', 'Fmaj7'], pattern: [0, 1, 2, 3, 4, 3, 2, 1] },
  evening: { stepDur: 0.58, chords: ['Dm7', 'G7'],       pattern: [0, 2, 1, 3, 4, 2, 3, 1] },
  night:   { stepDur: 0.68, chords: ['Am7', 'Em7'],      pattern: [0, -1, 2, -1, 3, -1, 1, 4] },
};
function moodKind(m) {
  if (m === 'morning' || m === 'noon') return 'day';
  if (m === 'sunset' || m === 'dusk' || m === 'convenience') return 'evening';
  return 'night'; // night · rain
}

/* ---------- AudioContext ---------- */
let ctx = null, master = null, bgmBus = null, bgmFilter = null, sfxBus = null;
let active = false;         // VN 플레이 화면 활성 여부
let kind = 'day';
let timer = null, nextTime = 0, stepIdx = 0, chordIdx = 0;

const BGM_GAIN = 0.52;
const BGM_NOTE = 0.16;
const BGM_BASS = 0.2;
const SFX_GAIN = 0.85;

function ensureCtx() {
  if (!AC) return null;
  if (ctx) return ctx;
  try {
    ctx = new AC();
    master = ctx.createDynamicsCompressor();
    master.threshold.value = -18; master.knee.value = 24; master.ratio.value = 4;
    master.attack.value = 0.01; master.release.value = 0.28;
    master.connect(ctx.destination);

    bgmBus = ctx.createGain(); bgmBus.gain.value = 0;
    bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass'; bgmFilter.frequency.value = 1700; bgmFilter.Q.value = 0.4;
    bgmBus.connect(bgmFilter); bgmFilter.connect(master);

    sfxBus = ctx.createGain(); sfxBus.gain.value = SFX_GAIN;
    sfxBus.connect(master);
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

function applyBus() {
  if (!ctx || !bgmBus) return;
  const want = (state.bgm && active && !state.muted) ? Math.max(0.0001, BGM_GAIN * (state.bgmVol / 100)) : 0.0001;
  try {
    bgmBus.gain.cancelScheduledValues(ctx.currentTime);
    bgmBus.gain.setTargetAtTime(want, ctx.currentTime, 0.18);
  } catch { bgmBus.gain.value = want; }
}
function applySfxBus() {
  if (!ctx || !sfxBus) return;
  const want = state.muted ? 0.0001 : Math.max(0.0001, SFX_GAIN * (state.sfxVol / 100));
  try { sfxBus.gain.setTargetAtTime(want, ctx.currentTime, 0.05); }
  catch { sfxBus.gain.value = want; }
}

/* ---------- BGM 스케줄러 ---------- */
function startScheduler() {
  if (timer || !ctx) return;
  nextTime = ctx.currentTime + 0.12;
  timer = setInterval(tick, 120);
}
function tick() {
  if (!ctx) return;
  if (ctx.state !== 'running') return;
  if (!state.bgm || !active) { nextTime = ctx.currentTime + 0.08; return; }
  const K = KINDS[kind] || KINDS.day;
  let guard = 0;
  while (nextTime < ctx.currentTime + 0.4 && guard++ < 6) {
    const idx = K.pattern[stepIdx % K.pattern.length];
    if (idx >= 0) {
      const chord = CHORDS[K.chords[chordIdx % K.chords.length]] || CHORDS.Cmaj7;
      const midiNote = chord[idx] ?? chord[1];
      const freq = midi(midiNote);
      const isBass = idx === 0;
      playBgmTone(freq, nextTime, isBass ? 2.6 : 1.9, isBass ? BGM_BASS : BGM_NOTE);
    }
    nextTime += K.stepDur;
    stepIdx++;
    if (stepIdx % K.pattern.length === 0) chordIdx = (chordIdx + 1) % K.chords.length;
  }
}
function playBgmTone(freq, t, dur, vol) {
  if (!ctx || !bgmBus) return;
  const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = freq;
  const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq; o2.detune.value = 3;
  const g = ctx.createGain();
  const g2 = ctx.createGain(); g2.gain.value = 0.2;
  o1.connect(g); o2.connect(g2); g2.connect(g);
  const t0 = Math.max(t, ctx.currentTime + 0.01);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o1.start(t0); o2.start(t0);
  o1.stop(t0 + dur + 0.06); o2.stop(t0 + dur + 0.06);
  g.connect(bgmBus);
}

/* ---------- SFX ---------- */
function tone(t, freq, dur, vol, type = 'sine', endFreq = null) {
  if (!ctx || !sfxBus) return;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(sfxBus);
  o.start(t); o.stop(t + dur + 0.04);
}
function playSfx(name) {
  if (!state.sfx || state.muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.01;
  switch (name) {
    case 'advance': // 부드러운 페이지 틱
      tone(t, 1150, 0.05, 0.032, 'sine');
      tone(t + 0.008, 1480, 0.035, 0.014, 'sine');
      break;
    case 'hover': // 선택지 호버 — 아주 작은 차임
      tone(t, 1318, 0.06, 0.016, 'sine');
      break;
    case 'choice': // 선택지 클릭 — 맑은 두 음 차임
      tone(t, 880, 0.16, 0.04, 'sine');
      tone(t + 0.07, 1318.5, 0.22, 0.04, 'sine');
      break;
    case 'affup': // 호감도 상승 — 두 음 상승 화음
      tone(t, 659.25, 0.34, 0.04, 'triangle');
      tone(t + 0.06, 783.99, 0.34, 0.038, 'triangle');
      tone(t + 0.12, 1046.5, 0.42, 0.036, 'triangle');
      break;
    case 'hidden': // 히든 대사 — 은은한 코드
      tone(t, 523.25, 1.1, 0.034, 'sine');
      tone(t + 0.02, 659.25, 1.1, 0.03, 'sine');
      tone(t + 0.04, 783.99, 1.2, 0.028, 'sine');
      break;
    case 'crystal': // v2.12 선택 결과 크리스탈 — 반짝이는 아르페지오
      tone(t, 1046.5, 0.18, 0.03, 'sine');
      tone(t + 0.06, 1318.5, 0.2, 0.028, 'sine');
      tone(t + 0.12, 1568, 0.24, 0.026, 'sine');
      tone(t + 0.19, 2093, 0.34, 0.022, 'sine');
      break;
    case 'ending': // 엔딩 전환 — 여운 있는 코드
      tone(t, 392, 1.5, 0.04, 'triangle');
      tone(t + 0.05, 493.88, 1.5, 0.036, 'triangle');
      tone(t + 0.1, 587.33, 1.6, 0.034, 'triangle');
      tone(t + 0.18, 783.99, 1.7, 0.03, 'sine');
      break;
    default:
      break;
  }
}

/* ---------- unlock (첫 제스처) ---------- */
let unlockedOnce = false;
function unlock() {
  if (!AC) return;
  const c = ensureCtx();
  if (!c) return;
  if (c.state === 'suspended') { c.resume().catch(() => {}); }
  startScheduler();
  if (!unlockedOnce) { unlockedOnce = true; applyBus(); }
}

if (typeof document !== 'undefined') {
  const onGesture = () => unlock();
  document.addEventListener('pointerdown', onGesture, { passive: true });
  document.addEventListener('keydown', onGesture, { passive: true });
  document.addEventListener('touchstart', onGesture, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    try {
      if (document.hidden) { if (ctx.state === 'running') ctx.suspend().catch(() => {}); }
      else if (state.bgm || state.sfx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); }
    } catch { /* noop */ }
  });
}

/* ---------- 공개 API ---------- */
export const vnAudio = {
  get bgmOn() { return state.bgm; },
  get sfxOn() { return state.sfx; },
  get muted() { return state.muted; },
  get volumes() { return { bgmVol: state.bgmVol, sfxVol: state.sfxVol, muted: state.muted }; },
  /** 통합 설정(⚙)의 음량·음소거 — 0~100 볼륨, muted는 즉시 반영 */
  setVolumes(v = {}) {
    if (v.bgmVol !== undefined) state.bgmVol = clampVol(v.bgmVol);
    if (v.sfxVol !== undefined) state.sfxVol = clampVol(v.sfxVol);
    if (typeof v.muted === 'boolean') state.muted = v.muted;
    persist();
    applyBus();
    applySfxBus();
    return this.volumes;
  },
  setBgm(on) {
    state.bgm = !!on; persist();
    if (state.bgm) unlock();
    applyBus();
    return state.bgm;
  },
  setSfx(on) {
    state.sfx = !!on; persist();
    if (state.sfx) unlock();
    return state.sfx;
  },
  unlock,
  /** VN 플레이 화면 진입/이탈 — 이탈 시 BGM 페이드아웃 */
  setActive(on) {
    active = !!on;
    if (active) { ensureCtx(); startScheduler(); }
    applyBus();
    applySfxBus();
  },
  /** 장면 무드에 맞는 BGM 루프로 전환 (morning/noon·sunset/dusk/convenience·night/rain) */
  setScene(mood) {
    const k = moodKind(mood || 'noon');
    if (k !== kind) { kind = k; stepIdx = 0; chordIdx = 0; }
    active = true;
    ensureCtx(); startScheduler(); applyBus(); applySfxBus();
  },
  playSfx,
  toggleBgm() {
    state.bgm = !state.bgm;
    persist();
    if (state.bgm) unlock();
    applyBus();
    return state.bgm;
  },
  toggleSfx() {
    state.sfx = !state.sfx;
    persist();
    if (state.sfx) { unlock(); playSfx('hover'); }
    return state.sfx;
  },
};
