// Small wooden-board sounds made on the fly, so there are no audio files to load.
const KEY = "chess-coach-sound";
let ctx = null, on = true;
try { on = localStorage.getItem(KEY) !== "off"; } catch { /* default on */ }
export const soundOn = () => on;
export function setSound(v) { on = v; try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* this visit only */ } if (v) play("move"); }

// A short knock: a burst of filtered noise plus a low thump.
function knock(t, vol = 1, tone = 1) {
  const len = 0.07, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.011));
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = buf; f.type = "bandpass"; f.frequency.value = 1500 * tone; f.Q.value = 1.1; g.gain.value = 0.55 * vol;
  n.connect(f).connect(g).connect(ctx.destination); n.start(t);
  note(t, 190 * tone, 0.09, 0.4 * vol, "sine", 110 * tone);
}
function note(t, hz, len, vol, type = "triangle", to) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(hz, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.02);
}
const KIT = {
  move: t => knock(t),
  capture: t => { knock(t, 1.1, 1.5); knock(t + 0.045, 1.1, 0.75); },
  castle: t => { knock(t); knock(t + 0.11, 0.9, 0.9); },
  check: t => { knock(t); note(t + 0.03, 740, 0.16, 0.16); },
  promote: t => { knock(t); note(t + 0.04, 520, 0.12, 0.14); note(t + 0.12, 780, 0.2, 0.14); },
  mate: t => { knock(t, 1.2); [440, 554, 659].forEach((h, i) => note(t + 0.06 + i * 0.09, h, 0.35, 0.13)); },
  brilliant: t => [880, 1175, 1568, 2093].forEach((h, i) => note(t + 0.1 + i * 0.06, h, 0.3, 0.09, "sine")),
  right: t => { note(t + 0.05, 587, 0.14, 0.14); note(t + 0.15, 880, 0.24, 0.14); },
  wrong: t => note(t + 0.02, 220, 0.2, 0.16, "triangle", 155),
};
export function play(kind) {
  if (!on || !KIT[kind]) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    // Browsers keep audio off until the first tap; a sound asked for before then is dropped, not queued.
    if (ctx.state !== "running") { ctx.resume().then(() => { if (navigator.userActivation?.isActive !== false) KIT[kind](ctx.currentTime + 0.01); }).catch(() => {}); return; }
    KIT[kind](ctx.currentTime + 0.005);
  } catch { /* no audio here */ }
}
