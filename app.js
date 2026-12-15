'use strict';

/* ------------------------------------------------------------------ *
 *  Euclid — Euclidean rhythm box
 *  Four voices, four orbits, hits spread as evenly as possible.
 * ------------------------------------------------------------------ */

const TRACK_DEFS = [
  { id: 'kick', name: 'Kick', color: '#ffb454', rgb: [255, 180, 84], velocity: 1.0, send: 0 },
  { id: 'rim', name: 'Rim', color: '#ff7b6b', rgb: [255, 123, 107], velocity: 0.74, send: 0.14 },
  { id: 'clap', name: 'Clap', color: '#c39bff', rgb: [195, 155, 255], velocity: 0.82, send: 0.18 },
  { id: 'hat', name: 'Hat', color: '#6fe3c2', rgb: [111, 227, 194], velocity: 0.6, send: 0.08 },
];

const RINGS = [140, 220, 300, 380];
const CANVAS = 1000;
const CX = 500;
const CY = 500;
const TAU = Math.PI * 2;
const N_MIN = 2;
const N_MAX = 16;

// Tracks are [steps n, hits k, shift rot] for Kick, Rim, Clap, Hat.
const PRESETS = [
  { id: 'tresillo', name: 'Tresillo', note: '3 + 3 + 2', tracks: [[8, 3, 0], [8, 2, 2], [8, 1, 4], [8, 4, 1]] },
  { id: 'cinquillo', name: 'Cinquillo', note: '5 + 3 + 2', tracks: [[8, 2, 0], [8, 5, 0], [8, 1, 4], [8, 4, 1]] },
  { id: 'bembe', name: 'Bembé', note: '7 in 12', tracks: [[12, 3, 0], [12, 7, 0], [12, 2, 3], [12, 6, 1]] },
  { id: 'cross', name: 'Cross-rhythm', note: '8 · 12 · 6 · 12', tracks: [[8, 3, 0], [12, 4, 0], [6, 2, 0], [12, 8, 0]] },
  { id: 'prime', name: 'Prime orbits', note: '5 · 7 · 9 · 11', tracks: [[5, 2, 0], [7, 3, 1], [9, 4, 2], [11, 5, 4]] },
];

const SHUFFLE_RANGES = [
  { ns: [6, 8, 10, 12], ks: [2, 3, 4] },
  { ns: [5, 7, 8, 12], ks: [1, 2, 3] },
  { ns: [6, 8, 12, 16], ks: [1, 2, 3, 4] },
  { ns: [8, 12, 16], ks: [3, 4, 5, 6, 8] },
];

/* ------------------------------------------------------------------ *
 *  DOM
 * ------------------------------------------------------------------ */

const canvas = document.getElementById('orbit');
const octx = canvas.getContext('2d');
const shell = document.getElementById('shell');
const orbitCenter = document.getElementById('orbitCenter');
const ocName = document.getElementById('ocName');
const ocFormula = document.getElementById('ocFormula');
const ocPattern = document.getElementById('ocPattern');
const playBadge = document.getElementById('playBadge');
const stageHint = document.getElementById('stageHint');
const playBtn = document.getElementById('playBtn');
const playIcon = document.getElementById('playIcon');
const playLabel = document.getElementById('playLabel');
const shuffleBtn = document.getElementById('shuffleBtn');
const tempoInput = document.getElementById('tempo');
const tempoVal = document.getElementById('tempoVal');
const swingInput = document.getElementById('swing');
const swingVal = document.getElementById('swingVal');
const clockNote = document.getElementById('clockNote');
const presetsEl = document.getElementById('presets');
const presetNote = document.getElementById('presetNote');
const voicesEl = document.getElementById('voices');
const cycleInfo = document.getElementById('cycleInfo');
const voiceCount = document.getElementById('voiceCount');
const toastEl = document.getElementById('toast');
const panelEl = document.querySelector('.panel');

/* ------------------------------------------------------------------ *
 *  State
 * ------------------------------------------------------------------ */

const state = {
  bpm: 104,
  swing: 10,
  selected: 0,
  hovered: -1,
  preset: 'tresillo',
  playing: false,
  gVis: 0,
  tracks: TRACK_DEFS.map(() => ({
    n: 8,
    k: 3,
    rot: 0,
    muted: false,
    pattern: [],
    pulse: 0,
    lastHit: -1,
  })),
};

let voiceEls = [];
let chipEls = new Map();
let toastTimer = null;
let reduceMotion = false;

/* ------------------------------------------------------------------ *
 *  Math: Euclid & helpers
 * ------------------------------------------------------------------ */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function gcd(a, b) {
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

function lcm(a, b) {
  return (a / gcd(a, b)) * b;
}

// Bjorklund's algorithm: distribute k hits as evenly as possible over n steps.
function euclid(k, n) {
  if (k <= 0) return new Array(n).fill(0);
  if (k >= n) return new Array(n).fill(1);

  let front = [];
  let back = [];
  for (let i = 0; i < k; i++) front.push([1]);
  for (let i = 0; i < n - k; i++) back.push([0]);

  while (back.length > 1) {
    const count = Math.min(front.length, back.length);
    const merged = [];
    for (let i = 0; i < count; i++) merged.push(front[i].concat(back[i]));
    const leftover = front.length > count ? front.slice(count) : back.slice(count);
    front = merged;
    back = leftover;
  }

  const out = [];
  for (const group of front) for (const v of group) out.push(v);
  for (const group of back) for (const v of group) out.push(v);
  return out;
}

function computePattern(track) {
  const base = euclid(track.k, track.n);
  const n = track.n;
  const rot = ((track.rot % n) + n) % n;
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = base[(i - rot + n) % n];
  track.pattern = out;
}

function stepDur() {
  return 60 / (state.bpm * 2);
}

function swingFraction() {
  return state.swing / 100;
}

function cycleSteps() {
  return state.tracks.reduce((acc, t) => lcm(acc, t.n), 1);
}

function formatCycle(seconds) {
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function patternString(pattern) {
  return pattern.map((v) => (v ? 'x' : '·')).join('');
}

/* ------------------------------------------------------------------ *
 *  Audio
 * ------------------------------------------------------------------ */

const audio = {
  ctx: null,
  master: null,
  reverb: null,
  noise: null,
  session: null,
  timer: null,
  origin: 0,
  nextG: 0,
  nextTime: 0,
  lastScheduledTime: -1,
  ticks: [],
  fireIndex: 0,
};

function makeNoise(ctx, seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function makeImpulse(ctx, seconds, decay) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buffer = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const white = Math.random() * 2 - 1;
      last = last * 0.55 + white * 0.45;
      const attack = i < rate * 0.006 ? i / (rate * 0.006) : 1;
      data[i] = last * Math.pow(1 - t, decay) * attack;
    }
  }
  return buffer;
}

function ensureAudio() {
  if (audio.ctx) return audio.ctx;

  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();

  const master = ctx.createGain();
  master.gain.value = 0.82;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 14;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.18;

  master.connect(comp);
  comp.connect(ctx.destination);

  const reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse(ctx, 1.15, 2.8);
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.value = 0.9;
  reverb.connect(reverbReturn);
  reverbReturn.connect(master);

  audio.ctx = ctx;
  audio.master = master;
  audio.reverb = reverb;
  audio.noise = makeNoise(ctx, 2);

  return ctx;
}

function newSession() {
  const ctx = audio.ctx;
  const dry = ctx.createGain();
  dry.gain.value = 1;
  dry.connect(audio.master);
  const wet = ctx.createGain();
  wet.gain.value = 1;
  wet.connect(audio.reverb);
  return { dry, wet };
}

function closeSession(session, now) {
  if (!session) return;
  try {
    session.dry.gain.cancelScheduledValues(now);
    session.dry.gain.setTargetAtTime(0.0001, now, 0.012);
    session.wet.gain.cancelScheduledValues(now);
    session.wet.gain.setTargetAtTime(0.0001, now, 0.012);
  } catch (_) {
    /* already closed */
  }
  setTimeout(() => {
    try {
      session.dry.disconnect();
      session.wet.disconnect();
    } catch (_) {
      /* already disconnected */
    }
  }, 500);
}

function sendTo(ctx, node, target, amount) {
  if (!target || !amount) return;
  const g = ctx.createGain();
  g.gain.value = amount;
  node.connect(g);
  g.connect(target);
}

function trigKick(ctx, time, vel, out) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(158, time);
  osc.frequency.exponentialRampToValueAtTime(54, time + 0.085);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.32);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(1.0 * vel, time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.4);
  osc.connect(gain);
  gain.connect(out);
  osc.start(time);
  osc.stop(time + 0.44);

  const click = ctx.createOscillator();
  click.type = 'triangle';
  click.frequency.setValueAtTime(760, time);
  click.frequency.exponentialRampToValueAtTime(130, time + 0.025);
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(0.22 * vel, time);
  cg.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
  click.connect(cg);
  cg.connect(out);
  click.start(time);
  click.stop(time + 0.05);
}

function trigRim(ctx, time, vel, out, rev, noise) {
  const partials = [
    [1680, 0.4, 0.042],
    [820, 0.24, 0.058],
    [2480, 0.12, 0.026],
  ];
  for (const [freq, level, decay] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.86, time + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(level * vel, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.connect(g);
    g.connect(out);
    sendTo(ctx, g, rev, 0.14);
    osc.start(time);
    osc.stop(time + decay + 0.03);
  }

  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 3200;
  bp.Q.value = 1.2;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.22 * vel, time);
  ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);
  src.connect(bp);
  bp.connect(ng);
  ng.connect(out);
  src.start(time, Math.random() * 1.2, 0.04);
}

function trigClap(ctx, time, vel, out, rev, noise) {
  const bus = ctx.createGain();
  bus.gain.value = 1;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1250;
  bp.Q.value = 0.85;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 480;
  bus.connect(bp);
  bp.connect(hp);
  hp.connect(out);
  sendTo(ctx, hp, rev, 0.2);

  const bursts = [
    [0, 0.84, 0.016],
    [0.013, 0.68, 0.016],
    [0.026, 0.76, 0.018],
    [0.04, 0.9, 0.2],
  ];
  for (const [dt, level, decay] of bursts) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const g = ctx.createGain();
    const t0 = time + dt;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(level * vel, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    src.connect(g);
    g.connect(bus);
    src.start(t0, Math.random() * 1.3, decay + 0.05);
  }
}

function trigHat(ctx, time, vel, out, rev, noise) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7200;
  const peak = ctx.createBiquadFilter();
  peak.type = 'peaking';
  peak.frequency.value = 9500;
  peak.gain.value = 5;
  peak.Q.value = 1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.34 * vel, time + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.048);
  src.connect(hp);
  hp.connect(peak);
  peak.connect(g);
  g.connect(out);
  sendTo(ctx, g, rev, 0.08);
  src.start(time, Math.random() * 1.2, 0.07);
}

function triggerSound(ctx, index, time, session) {
  const def = TRACK_DEFS[index];
  const vel = def.velocity;
  if (index === 0) trigKick(ctx, time, vel, session.dry);
  else if (index === 1) trigRim(ctx, time, vel, session.dry, session.wet, audio.noise);
  else if (index === 2) trigClap(ctx, time, vel, session.dry, session.wet, audio.noise);
  else trigHat(ctx, time, vel, session.dry, session.wet, audio.noise);
}

/* ------------------------------------------------------------------ *
 *  Transport
 * ------------------------------------------------------------------ */

function tickTime(g, origin, dur, swing) {
  return origin + g * dur + ((g & 1) ? swing * dur : 0);
}

function scheduleTick(g, time, dur) {
  const hits = [];
  for (let i = 0; i < state.tracks.length; i++) {
    const t = state.tracks[i];
    const step = ((g % t.n) + t.n) % t.n;
    if (!t.muted && t.pattern[step]) {
      hits.push({ track: i, step });
      triggerSound(audio.ctx, i, time, audio.session);
    }
  }
  audio.ticks.push({ g, time, dur, hits });
}

function scheduleAhead() {
  const ctx = audio.ctx;
  if (!ctx || !state.playing) return;
  const dur = stepDur();
  const sw = swingFraction();
  // While the tab is hidden, timers are throttled; look further ahead so the beat keeps going.
  const horizon = ctx.currentTime + (document.hidden ? 1.6 : 0.14);
  let guard = 0;
  while (audio.nextTime < horizon && guard < 16) {
    scheduleTick(audio.nextG, audio.nextTime, dur);
    audio.lastScheduledTime = audio.nextTime;
    audio.nextG++;
    audio.nextTime = tickTime(audio.nextG, audio.origin, dur, sw);
    guard++;
  }

  // Drop ticks that are long past; keep a couple for interpolation.
  const cutoff = ctx.currentTime - 0.8;
  while (audio.ticks.length > 4 && audio.fireIndex > 2 && audio.ticks[0].time < cutoff) {
    audio.ticks.shift();
    audio.fireIndex--;
  }
}

// Re-anchor the grid so a new tempo or swing applies from the next unscheduled tick.
function reschedule() {
  const ctx = audio.ctx;
  if (!ctx || !state.playing) return;
  const dur = stepDur();
  const sw = swingFraction();
  const now = ctx.currentTime;
  // Never squeeze the next tick right behind one that is already queued.
  let next = now + 0.03;
  const floor = audio.lastScheduledTime + dur * 0.8;
  if (floor > next) next = floor;
  const off = (audio.nextG & 1) ? sw * dur : 0;
  audio.origin = next - audio.nextG * dur - off;
  audio.nextTime = next;
  scheduleAhead();
}

document.addEventListener('visibilitychange', () => {
  if (state.playing) scheduleAhead();
});

function startTransport() {
  const ctx = ensureAudio();
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (audio.session) closeSession(audio.session, ctx.currentTime);
  audio.session = newSession();

  const dur = stepDur();
  const sw = swingFraction();
  audio.origin = ctx.currentTime + 0.12;
  audio.nextG = 0;
  audio.lastScheduledTime = audio.origin - 0.01;
  audio.ticks = [];
  audio.fireIndex = 0;
  audio.nextTime = tickTime(0, audio.origin, dur, sw);

  state.playing = true;
  state.gVis = 0;
  for (const t of state.tracks) {
    t.pulse = 0;
    t.lastHit = -1;
  }

  audio.timer = setInterval(scheduleAhead, 25);
  scheduleAhead();
  updateTransportUI();
}

function stopTransport() {
  if (audio.timer) {
    clearInterval(audio.timer);
    audio.timer = null;
  }
  const ctx = audio.ctx;
  if (ctx && audio.session) closeSession(audio.session, ctx.currentTime);
  audio.session = null;
  audio.ticks = [];
  audio.fireIndex = 0;

  state.playing = false;
  state.gVis = 0;
  for (const t of state.tracks) {
    t.pulse = 0;
    t.lastHit = -1;
  }
  updateTransportUI();
}

function togglePlay() {
  if (state.playing) stopTransport();
  else startTransport();
}

/* ------------------------------------------------------------------ *
 *  UI sync
 * ------------------------------------------------------------------ */

function buildPresets() {
  presetsEl.innerHTML = PRESETS.map((p) => `<button type="button" class="chip" data-preset="${p.id}" aria-pressed="false" title="${p.name} — ${p.note}">${p.name}</button>`).join('');
  for (const btn of presetsEl.querySelectorAll('.chip')) {
    chipEls.set(btn.dataset.preset, btn);
  }
}

function buildVoices() {
  voicesEl.innerHTML = state.tracks.map((t, i) => {
    const def = TRACK_DEFS[i];
    return `
      <div class="voice" data-index="${i}" style="--c:${def.color}">
        <div class="v-head">
          <button type="button" class="v-pick" aria-label="Inspect ${def.name}">
            <span class="v-dot" aria-hidden="true"></span>
            <span class="v-name">${def.name}</span>
            <span class="v-formula" data-formula>E(${t.k}, ${t.n})</span>
          </button>
          <button type="button" class="mute-btn" aria-pressed="false" aria-label="Mute ${def.name}" title="Mute ${def.name}">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 8v4h3l4 3.2V4.8L7 8H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
              <path class="wave" d="M13.6 7.4a3.6 3.6 0 0 1 0 5.2M15.8 5.3a6.6 6.6 0 0 1 0 9.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              <path class="slash" d="M3.8 3.8 16.2 16.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
            </svg>
          </button>
        </div>
        <div class="steppers">
          ${['n', 'k', 'rot'].map((field) => {
            const labels = { n: 'Steps', k: 'Hits', rot: 'Shift' };
            const min = field === 'n' ? N_MIN : field === 'k' ? 0 : 0;
            return `
              <div class="stepper" data-field="${field}">
                <span class="step-label">${labels[field]}</span>
                <div class="step-ctl">
                  <button type="button" class="step-btn" data-field="${field}" data-delta="-1" aria-label="Decrease ${labels[field]} for ${def.name}">−</button>
                  <span class="step-val" data-val="${field}">${t[field]}</span>
                  <button type="button" class="step-btn" data-field="${field}" data-delta="1" aria-label="Increase ${labels[field]} for ${def.name}">+</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>`;
  }).join('');
  voiceEls = Array.from(voicesEl.querySelectorAll('.voice'));
}

function syncVoices() {
  state.tracks.forEach((t, i) => {
    const el = voiceEls[i];
    const def = TRACK_DEFS[i];
    el.classList.toggle('is-selected', state.selected === i);
    el.classList.toggle('is-muted', t.muted);

    el.querySelector('[data-formula]').textContent = `E(${t.k}, ${t.n})`;
    for (const field of ['n', 'k', 'rot']) {
      el.querySelector(`[data-val="${field}"]`).textContent = String(t[field]);
    }

    const minus = el.querySelector('.stepper[data-field="n"] [data-delta="-1"]');
    const plus = el.querySelector('.stepper[data-field="n"] [data-delta="1"]');
    minus.disabled = t.n <= N_MIN;
    plus.disabled = t.n >= N_MAX;

    const kMinus = el.querySelector('.stepper[data-field="k"] [data-delta="-1"]');
    const kPlus = el.querySelector('.stepper[data-field="k"] [data-delta="1"]');
    kMinus.disabled = t.k <= 0;
    kPlus.disabled = t.k >= t.n;

    const rotMinus = el.querySelector('.stepper[data-field="rot"] [data-delta="-1"]');
    const rotPlus = el.querySelector('.stepper[data-field="rot"] [data-delta="1"]');
    rotMinus.disabled = t.n <= 1;
    rotPlus.disabled = t.n <= 1;

    const muteBtn = el.querySelector('.mute-btn');
    muteBtn.setAttribute('aria-pressed', String(t.muted));
    muteBtn.setAttribute('aria-label', `${t.muted ? 'Unmute' : 'Mute'} ${def.name}`);
    muteBtn.title = `${t.muted ? 'Unmute' : 'Mute'} ${def.name}`;
  });
}

function syncPresetUI() {
  const preset = PRESETS.find((p) => p.id === state.preset);
  for (const [id, btn] of chipEls) {
    btn.setAttribute('aria-pressed', String(id === state.preset));
  }
  presetNote.textContent = preset ? preset.note : 'custom mix';
}

function updateCenter() {
  const index = state.hovered >= 0 ? state.hovered : state.selected;
  const def = TRACK_DEFS[index];
  const t = state.tracks[index];
  orbitCenter.style.setProperty('--c', def.color);
  ocName.textContent = def.name;
  ocFormula.textContent = `E(${t.k}, ${t.n})`;
  ocPattern.classList.toggle('is-long', t.n > 12);
  ocPattern.innerHTML = t.pattern.map((v) => (v ? '<b>x</b>' : '<i>·</i>')).join('');
}

function syncMeta() {
  const cyc = cycleSteps();
  cycleInfo.textContent = `Cycle: ${cyc} steps · ${formatCycle(cyc * stepDur())}`;
  const active = state.tracks.filter((t) => !t.muted).length;
  voiceCount.textContent = `${active} of ${state.tracks.length} sounding`;
  clockNote.textContent = state.swing === 0 ? 'straight 8ths' : `${state.swing}% swing`;
  tempoVal.textContent = `${state.bpm} BPM`;
  swingVal.textContent = `${state.swing}%`;
}

function syncUI() {
  syncVoices();
  syncPresetUI();
  syncMeta();
  updateCenter();
}

function updateTransportUI() {
  playBtn.setAttribute('aria-pressed', String(state.playing));
  playLabel.textContent = state.playing ? 'Stop' : 'Play';
  playIcon.innerHTML = state.playing
    ? '<rect x="6" y="6" width="8" height="8" rx="1.2" fill="currentColor"/>'
    : '<path d="M6.6 4.3v11.4L15.6 10 6.6 4.3z" fill="currentColor"/>';
  playBadge.hidden = !state.playing;
  shell.classList.toggle('is-playing', state.playing);
  stageHint.textContent = state.playing
    ? 'Space stops the clock · Click a ring to inspect a voice'
    : 'Hover or click a ring to inspect a voice';
}

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2000);
}

/* ------------------------------------------------------------------ *
 *  Mutations
 * ------------------------------------------------------------------ */

function loadPreset(id) {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) return;
  state.tracks.forEach((t, i) => {
    const [n, k, rot] = preset.tracks[i];
    t.n = n;
    t.k = k;
    t.rot = rot;
    t.muted = false;
    t.pulse = 0;
    t.lastHit = -1;
    computePattern(t);
  });
  state.preset = id;
  syncUI();
}

function changeTrack(index, field, delta) {
  const t = state.tracks[index];

  if (field === 'n') {
    t.n = clamp(t.n + delta, N_MIN, N_MAX);
    if (t.k > t.n) t.k = t.n;
    if (t.rot > t.n - 1) t.rot = t.n - 1;
  } else if (field === 'k') {
    t.k = clamp(t.k + delta, 0, t.n);
  } else if (field === 'rot') {
    t.rot = ((t.rot + delta) % t.n + t.n) % t.n;
  }

  t.pulse = 0;
  t.lastHit = -1;
  computePattern(t);
  state.preset = 'custom';
  syncUI();
}

function toggleMute(index) {
  const t = state.tracks[index];
  t.muted = !t.muted;
  if (t.muted) {
    t.pulse = 0;
    t.lastHit = -1;
  }
  syncUI();
}

function selectVoice(index) {
  if (index < 0 || index >= state.tracks.length) return;
  state.selected = index;
  syncVoices();
  updateCenter();
  const card = voiceEls[index];
  if (card && panelEl.scrollHeight > panelEl.clientHeight + 4) {
    const pr = panelEl.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    if (cr.top < pr.top + 10 || cr.bottom > pr.bottom - 10) {
      panelEl.scrollTop += cr.top - pr.top - 52;
    }
  }
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function shuffleOrbits() {
  const before = state.tracks.map((t) => `${t.n}:${t.k}:${t.rot}`).join('|');
  let guard = 0;
  do {
    state.tracks.forEach((t, i) => {
      const range = SHUFFLE_RANGES[i];
      t.n = pick(range.ns);
      t.k = Math.min(t.n, pick(range.ks));
      t.rot = Math.floor(Math.random() * t.n);
      t.muted = false;
      t.pulse = 0;
      t.lastHit = -1;
      computePattern(t);
    });
    guard++;
  } while (state.tracks.map((t) => `${t.n}:${t.k}:${t.rot}`).join('|') === before && guard < 8);

  state.preset = 'custom';
  syncUI();
  toast(`Shuffled — one cycle is ${cycleSteps()} steps`);
}

/* ------------------------------------------------------------------ *
 *  Events
 * ------------------------------------------------------------------ */

playBtn.addEventListener('click', togglePlay);
shuffleBtn.addEventListener('click', shuffleOrbits);

tempoInput.addEventListener('input', () => {
  state.bpm = Number(tempoInput.value);
  syncMeta();
  reschedule();
});

swingInput.addEventListener('input', () => {
  state.swing = Number(swingInput.value);
  syncMeta();
  reschedule();
});

presetsEl.addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (chip) loadPreset(chip.dataset.preset);
});

voicesEl.addEventListener('click', (event) => {
  const mute = event.target.closest('.mute-btn');
  if (mute) {
    toggleMute(Number(mute.closest('.voice').dataset.index));
    return;
  }
  const step = event.target.closest('.step-btn');
  if (step) {
    changeTrack(Number(step.closest('.voice').dataset.index), step.dataset.field, Number(step.dataset.delta));
    return;
  }
  const pickBtn = event.target.closest('.v-pick');
  if (pickBtn) selectVoice(Number(pickBtn.closest('.voice').dataset.index));
});

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const tag = event.target && event.target.tagName ? event.target.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
  if (event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) togglePlay();
  }
});

function pointerTrack(event) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return -1;
  const x = ((event.clientX - rect.left) / rect.width) * CANVAS;
  const y = ((event.clientY - rect.top) / rect.height) * CANVAS;
  const dist = Math.hypot(x - CX, y - CY);
  let best = -1;
  let bestD = 33;
  for (let i = 0; i < RINGS.length; i++) {
    const d = Math.abs(dist - RINGS[i]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

canvas.addEventListener('pointermove', (event) => {
  const track = pointerTrack(event);
  if (track !== state.hovered) {
    state.hovered = track;
    canvas.style.cursor = track >= 0 ? 'pointer' : 'default';
    updateCenter();
  }
});

canvas.addEventListener('pointerleave', () => {
  if (state.hovered !== -1) {
    state.hovered = -1;
    canvas.style.cursor = 'default';
    updateCenter();
  }
});

canvas.addEventListener('click', (event) => {
  const track = pointerTrack(event);
  if (track >= 0) selectVoice(track);
});

/* ------------------------------------------------------------------ *
 *  Canvas
 * ------------------------------------------------------------------ */

function mulberry32(seed) {
  let a = seed;
  return function rand() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const starRand = mulberry32(20261215);
const STARS = Array.from({ length: 130 }, () => ({
  x: 20 + starRand() * 960,
  y: 20 + starRand() * 960,
  r: 0.7 + starRand() * 1.4,
  a: 0.12 + starRand() * 0.4,
  p: starRand() * TAU,
  s: 0.4 + starRand() * 1.2,
}));

// A soft radial halo sprite per voice, pre-rendered once.
const HALOS = TRACK_DEFS.map((def) => {
  const sprite = document.createElement('canvas');
  sprite.width = 160;
  sprite.height = 160;
  const sc = sprite.getContext('2d');
  const grad = sc.createRadialGradient(80, 80, 0, 80, 80, 80);
  const [r, g, b] = def.rgb;
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.62)`);
  grad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.28)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  sc.fillStyle = grad;
  sc.fillRect(0, 0, 160, 160);
  return sprite;
});

function fireTick(tick) {
  for (const hit of tick.hits) {
    const tr = state.tracks[hit.track];
    tr.pulse = 1;
    tr.lastHit = hit.step;
  }
}

function updateVisual(now, dt) {
  for (const t of state.tracks) {
    if (t.pulse > 0) {
      t.pulse *= Math.exp(-6.5 * dt);
      if (t.pulse < 0.004) t.pulse = 0;
    }
  }

  if (!state.playing || !audio.ctx) {
    state.gVis = 0;
    return;
  }

  const ticks = audio.ticks;
  while (audio.fireIndex < ticks.length && ticks[audio.fireIndex].time <= now) {
    fireTick(ticks[audio.fireIndex]);
    audio.fireIndex++;
  }

  const prev = audio.fireIndex > 0 ? ticks[audio.fireIndex - 1] : null;
  const next = audio.fireIndex < ticks.length ? ticks[audio.fireIndex] : null;

  if (prev && next) {
    const span = Math.max(0.001, next.time - prev.time);
    const prog = clamp((now - prev.time) / span, 0, 1);
    state.gVis = prev.g + prog;
  } else if (prev) {
    state.gVis = prev.g + clamp((now - prev.time) / stepDur(), 0, 1);
  } else if (next) {
    state.gVis = next.g;
  }
}

function drawScene(timeSec) {
  const c = octx;
  c.clearRect(0, 0, CANVAS, CANVAS);

  // Deep night plate.
  const bg = c.createRadialGradient(CX, CY, 20, CX, CY, 700);
  bg.addColorStop(0, '#17273f');
  bg.addColorStop(0.5, '#0b1422');
  bg.addColorStop(1, '#05080e');
  c.fillStyle = bg;
  c.fillRect(0, 0, CANVAS, CANVAS);

  // Stars.
  for (const s of STARS) {
    const tw = reduceMotion ? 1 : 0.72 + 0.28 * Math.sin(timeSec * s.s + s.p);
    c.globalAlpha = s.a * tw;
    c.fillStyle = '#dfeaff';
    c.beginPath();
    c.arc(s.x, s.y, s.r, 0, TAU);
    c.fill();
  }
  c.globalAlpha = 1;

  // A dark pool in the middle so the readout sits on calm water.
  const pool = c.createRadialGradient(CX, CY, 10, CX, CY, 118);
  pool.addColorStop(0, 'rgba(7, 12, 21, 0.94)');
  pool.addColorStop(0.62, 'rgba(7, 12, 21, 0.72)');
  pool.addColorStop(1, 'rgba(7, 12, 21, 0)');
  c.fillStyle = pool;
  c.beginPath();
  c.arc(CX, CY, 118, 0, TAU);
  c.fill();

  // Astrolabe rim.
  c.save();
  c.strokeStyle = 'rgba(190, 215, 255, 0.18)';
  c.lineWidth = 1.3;
  c.beginPath();
  c.arc(CX, CY, 446, 0, TAU);
  c.stroke();
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU - Math.PI / 2;
    const major = i % 6 === 0;
    const r1 = major ? 447 : 449;
    const r2 = major ? 463 : 456;
    c.strokeStyle = major ? 'rgba(190, 215, 255, 0.34)' : 'rgba(190, 215, 255, 0.16)';
    c.lineWidth = major ? 1.7 : 1.1;
    c.beginPath();
    c.moveTo(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1);
    c.lineTo(CX + Math.cos(a) * r2, CY + Math.sin(a) * r2);
    c.stroke();
  }
  c.restore();

  // Orbits.
  for (let i = 0; i < state.tracks.length; i++) {
    const def = TRACK_DEFS[i];
    const tr = state.tracks[i];
    const [r, g, b] = def.rgb;
    const R = RINGS[i];
    const n = tr.n;
    const emph = i === state.selected || i === state.hovered;
    const dim = tr.muted ? 0.34 : 1;
    const isPlaying = state.playing;

    // Soft band for the hovered / selected ring.
    if (emph) {
      c.beginPath();
      c.arc(CX, CY, R, 0, TAU);
      c.strokeStyle = `rgba(${r}, ${g}, ${b}, ${i === state.hovered ? 0.085 : 0.055})`;
      c.lineWidth = 46;
      c.stroke();
    }

    // Guide circle.
    c.beginPath();
    c.arc(CX, CY, R, 0, TAU);
    c.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.28 + (emph ? 0.34 : 0)) * dim})`;
    c.lineWidth = emph ? 2 : 1.5;
    c.stroke();

    // Step marks.
    for (let s = 0; s < n; s++) {
      const a = -Math.PI / 2 + (s / n) * TAU;
      const x = CX + Math.cos(a) * R;
      const y = CY + Math.sin(a) * R;

      if (tr.pattern[s]) {
        const pulsing = tr.pulse > 0 && tr.lastHit === s && !tr.muted;
        const baseR = 11.4 + i * 0.6;

        // Coloured halo behind the hit.
        const haloSize = baseR * (5.2 + (pulsing ? tr.pulse * 2.6 : 0));
        c.globalAlpha = dim * (0.62 + (pulsing ? tr.pulse * 0.38 : 0));
        c.drawImage(HALOS[i], x - haloSize / 2, y - haloSize / 2, haloSize, haloSize);
        c.globalAlpha = 1;

        if (pulsing) {
          c.beginPath();
          c.arc(x, y, baseR + 6 + (1 - tr.pulse) * 30, 0, TAU);
          c.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.72 * tr.pulse})`;
          c.lineWidth = 2.6;
          c.stroke();
        }

        const dotR = baseR * (1 + (pulsing ? tr.pulse * 0.42 : 0));
        c.save();
        c.shadowColor = `rgba(${r}, ${g}, ${b}, 0.9)`;
        c.shadowBlur = pulsing ? 22 + tr.pulse * 24 : 14;
        c.beginPath();
        c.arc(x, y, dotR, 0, TAU);
        c.fillStyle = `rgba(${r}, ${g}, ${b}, ${dim})`;
        c.fill();
        c.restore();

        // Small specular core.
        c.beginPath();
        c.arc(x - dotR * 0.18, y - dotR * 0.2, Math.max(1.5, dotR * 0.3), 0, TAU);
        c.fillStyle = `rgba(255, 255, 255, ${0.55 * dim})`;
        c.fill();
      } else {
        c.beginPath();
        c.arc(x, y, 4.4, 0, TAU);
        c.fillStyle = `rgba(206, 224, 255, ${(0.28 + (emph ? 0.14 : 0)) * dim})`;
        c.fill();
      }
    }

    // Playhead.
    const pos = ((state.gVis % n) + n) % n;
    const ang = -Math.PI / 2 + (pos / n) * TAU;
    const px = CX + Math.cos(ang) * R;
    const py = CY + Math.sin(ang) * R;

    if (isPlaying) {
      const trailTotal = Math.min(0.62, (TAU / n) * 0.85);
      for (let k = 1; k <= 12; k++) {
        const a2 = ang - (k / 12) * trailTotal;
        const alpha = (1 - k / 13) * 0.55 * dim;
        c.beginPath();
        c.arc(CX + Math.cos(a2) * R, CY + Math.sin(a2) * R, 4.2 - k * 0.22, 0, TAU);
        c.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
        c.fill();
      }
    }

    const headHalo = 84;
    c.globalAlpha = dim * (isPlaying ? 0.9 : 0.55);
    c.drawImage(HALOS[i], px - headHalo / 2, py - headHalo / 2, headHalo, headHalo);
    c.globalAlpha = 1;

    c.save();
    c.shadowColor = def.color;
    c.shadowBlur = isPlaying ? 24 : 12;
    c.beginPath();
    c.arc(px, py, 7.2, 0, TAU);
    c.fillStyle = isPlaying ? `rgba(255, 255, 255, ${dim})` : `rgba(255, 255, 255, ${0.82 * dim})`;
    c.fill();
    c.restore();

    c.beginPath();
    c.arc(px, py, 12.2, 0, TAU);
    c.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.72 * dim})`;
    c.lineWidth = 1.8;
    c.stroke();
  }
}

let lastFrame = 0;

function frame(nowMs) {
  const now = audio.ctx ? audio.ctx.currentTime : 0;
  const dt = lastFrame ? Math.min(0.1, (nowMs - lastFrame) / 1000) : 0;
  lastFrame = nowMs;

  updateVisual(now, dt);
  drawScene(reduceMotion ? 0 : nowMs / 1000);
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ *
 *  Boot
 * ------------------------------------------------------------------ */

reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

buildPresets();
buildVoices();

state.bpm = Number(tempoInput.value);
state.swing = Number(swingInput.value);

loadPreset('tresillo');
updateTransportUI();

requestAnimationFrame(frame);
