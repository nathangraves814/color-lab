/* Color Lab — real paint mixing for small humans.
   Mixing happens in RYB pigment space (so blue + yellow really makes green),
   with white and black tracked separately as tint and shade. */
(function () {
'use strict';

/* Bump on every deploy, and bump VERSION in sw.js to match so the old cache is
   dropped. This string is rendered bottom-right: if it has not changed on the
   device, the device is still running the old build. */
var VERSION = 'v1.7.2';

/* ---------------------------------------------------------------- mixing */

// RYB cube corners -> display RGB. Trilinear blend between them (Gossett & Chen),
// with the corners hand-tuned so results land where a child's eye expects them.
var CORNERS = [
  [0,0,0, 1.00,1.00,1.00],  // nothing        -> white
  [1,0,0, 0.91,0.09,0.18],  // red
  [0,1,0, 1.00,0.90,0.05],  // yellow
  [0,0,1, 0.10,0.31,0.86],  // blue
  [1,1,0, 0.98,0.48,0.03],  // red + yellow   -> orange
  [1,0,1, 0.46,0.13,0.55],  // red + blue     -> purple
  [0,1,1, 0.00,0.63,0.25],  // yellow + blue  -> green
  [1,1,1, 0.36,0.23,0.11]   // all three      -> brown
];
var SHADE = [0.07, 0.06, 0.07]; // what "black paint" pulls toward

function rybToRgb(r, y, b) {
  var out = [0, 0, 0];
  for (var i = 0; i < CORNERS.length; i++) {
    var c = CORNERS[i];
    var w = (c[0] ? r : 1 - r) * (c[1] ? y : 1 - y) * (c[2] ? b : 1 - b);
    out[0] += w * c[3]; out[1] += w * c[4]; out[2] += w * c[5];
  }
  return out;
}
function lerp(a, b, t) { return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]; }

/* White and black are strong tinters: a dab changes a whole cup, so painters add
   dark to light a little at a time. Each paint's pull on a mix grows with how much
   white or black is in it (pure white or black pulls 1.5x, pink about 1.3x, a pure
   hue 1x). White and black stay equal so white + black is still a middle gray. */
var TINT_STRENGTH = 1.5;
/* Opposite colours cancel toward gray, so a little red dulls green rather than just
   darkening it (Golden's 4 green : 1 red is a muted green). MUTE is how far toward
   gray a mix goes at the worst point, which is a small dose of the opposite: 4 : 1,
   a quarter of the way to full cancellation. Bigger doses mostly darken instead,
   and full cancellation is left alone, so red + yellow + blue (and any 1:1 pair of
   opposites) still makes brown. */
var MUTE = 0.43;

function neutralShare(c) {   // 0 for a pure hue, 1 when all three primaries are equal
  var m = Math.max(c[0], c[1], c[2]);
  return m > 1e-6 ? Math.min(c[0], c[1], c[2]) / m : 0;
}

/* Mix any number of paints. Each paint is {c:[r,y,b], w:whiteAmount, k:blackAmount}.
   Repeating a paint is how a ratio is written: red, white, white is 1 red : 2 white.
   The chroma vectors are averaged by strength, then re-scaled back up so the hue
   stays as strong as the paints that went in, otherwise every mix would drift pale
   toward white. */
function mixPaints(paints) {
  var n = paints.length, c = [0, 0, 0], w = 0, k = 0, total = 0;
  var chromaWeight = 0, chromaPeak = 0, chromaNeutral = 0;
  for (var i = 0; i < n; i++) {
    var p = paints[i], pw = p.w || 0, pk = p.k || 0;
    var s = 1 + (TINT_STRENGTH - 1) * (pw + pk);
    c[0] += s * p.c[0]; c[1] += s * p.c[1]; c[2] += s * p.c[2];
    w += s * pw; k += s * pk; total += s;
    var m = Math.max(p.c[0], p.c[1], p.c[2]);
    if (m > 1e-6) { chromaWeight += s; chromaPeak += s * m; chromaNeutral += s * neutralShare(p.c); }
  }
  c = [c[0]/total, c[1]/total, c[2]/total]; w /= total; k /= total;

  var peak = Math.max(c[0], c[1], c[2]);
  if (peak <= 1e-6) return lerp([1, 1, 1], SHADE, k);   // only white, gray and black went in
  var scale = (chromaPeak / chromaWeight) / peak;
  c = [c[0]*scale, c[1]*scale, c[2]*scale];
  var rgb = rybToRgb(c[0], c[1], c[2]);

  // How much more neutral the mix is than its paints were: zero when nothing
  // cancelled (red + yellow, or brown + brown), 1 at full cancellation. The curve
  // peaks at d = 0.25 (4 : 1 of opposites), where it equals MUTE.
  var d = Math.max(0, neutralShare(c) - chromaNeutral / chromaWeight);
  var mute = MUTE * Math.sqrt(d) * Math.pow(1 - d, 1.5) / 0.3248;
  if (mute > 0) {
    var y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    rgb = lerp(rgb, [y, y, y], mute);
  }
  return lerp(lerp(rgb, [1, 1, 1], w), SHADE, k);
}

function toHex(rgb) {
  return '#' + rgb.map(function (v) {
    var n = Math.round(Math.max(0, Math.min(1, v)) * 255);
    return (n < 16 ? '0' : '') + n.toString(16);
  }).join('');
}
function hexToRgb(h) {
  h = h.replace('#', '');
  return [parseInt(h.slice(0,2),16)/255, parseInt(h.slice(2,4),16)/255, parseInt(h.slice(4,6),16)/255];
}

/* ------------------------------------------------------------ the paints */

var PAINTS = [
  { id:'red',       name:'red',        c:[1,0,0] },
  { id:'orange',    name:'orange',     c:[1,1,0] },
  { id:'yellow',    name:'yellow',     c:[0,1,0] },
  { id:'green',     name:'green',      c:[0,1,1] },
  { id:'blue',      name:'blue',       c:[0,0,1] },
  { id:'purple',    name:'purple',     c:[1,0,1] },

  { id:'pink',      name:'pink',       c:[1,0,0],       w:0.60 },
  { id:'peach',     name:'peach',      c:[1,0.55,0],    w:0.50 },
  { id:'gold',      name:'gold',       c:[0.40,1,0] },
  { id:'lime',      name:'lime',       c:[0,1,0.30] },
  { id:'skyblue',   name:'sky blue',   c:[0,0.15,1],    w:0.55 },
  { id:'lavender',  name:'lavender',   c:[1,0,1],       w:0.65 },

  { id:'magenta',   name:'magenta',    c:[1,0,0.25] },
  { id:'teal',      name:'teal',       c:[0,0.50,1] },
  { id:'mint',      name:'mint',       c:[0,1,1],       w:0.60 },
  { id:'brown',     name:'brown',      c:[1,0.80,0.50], k:0.15 },
  { id:'darkgreen', name:'dark green', c:[0,1,1],       k:0.45 },
  { id:'navy',      name:'navy',       c:[0,0,1],       k:0.50 },

  { id:'darkred',   name:'dark red',   c:[1,0,0],       k:0.45 },
  { id:'tan',       name:'tan',        c:[1,0.80,0.50], w:0.50 },
  { id:'white',     name:'white',      c:[0,0,0],       w:1.00 },
  { id:'silver',    name:'silver',     c:[0,0,0],       w:0.80, k:0.12 },
  { id:'gray',      name:'gray',       c:[0,0,0],       w:0.50, k:0.45 },
  { id:'black',     name:'black',      c:[0,0,0],       k:1.00 }
];
var BY_ID = {};
PAINTS.forEach(function (p) { p.hex = toHex(mixPaints([p])); BY_ID[p.id] = p; });

/* ------------------------------------------------------------- the names */

var NAMES = [
  ['red','#e0202a','🍎'],['crimson','#a5102a','🍒'],['cherry red','#c4121f','🍒'],
  ['dark red','#7d1418','🍷'],['maroon','#5e1a1e','🫘'],['burgundy','#6e1b33','🍷'],
  ['pink','#f4a0b0','🌸'],['pale purple','#e3d4ec','🪻'],['light pink','#f9cdd8','🌷'],['rose','#d94f6e','🌺'],
  ['dusty rose','#c08490','🌾'],['antique rose','#c56c8e','🌹'],['blush','#efc0b6','🌼'],['melon','#eda98c','🍈'],['vermilion','#e0451f','🔥'],
  ['scarlet','#c81912','🌹'],['brick red','#a5452f','🧱'],['coral','#f4796a','🪸'],
  ['salmon','#f0857a','🐟'],['terracotta','#c76a4a','🏺'],['rust','#9c4a1a','🍂'],
  ['orange','#f57c11','🍊'],['tangerine','#f6883a','🍊'],['dark orange','#c25a08','🎃'],['light orange','#fbb268','🥕'],
  ['peach','#f9b48e','🍑'],['apricot','#f5b35e','🥭'],['pumpkin','#e2701a','🎃'],
  ['amber','#e8962a','🍯'],['marigold','#eaa221','🌼'],['gold','#e8b31f','🏅'],
  ['butterscotch','#d99a4e','🍬'],['caramel','#b0752f','🍮'],['bronze','#94662a','🥉'],
  ['yellow','#ffe61a','🌻'],['sunflower','#ffd400','🌻'],['lemon','#f2ec52','🍋'],['light yellow','#fbef9a','🌼'],
  ['cream','#f7f0d8','🍦'],['mustard','#c8a01c','🌾'],['khaki','#b8a563','🪨'],
  ['olive','#7d7a1e','🫒'],['chartreuse','#b5d61c','🦎'],['lime','#a8d41c','🍈'],
  ['pear green','#c4d44e','🍐'],['moss green','#7a8a3c','🌾'],['olive green','#5c6b24','🥬'],
  ['green','#12a148','🌿'],['grass green','#4caf28','🌱'],['apple green','#6faa25','🍏'],['light green','#7ed194','🍏'],
  ['mint','#9adfb8','🍃'],['pale green','#cfeddd','🌱'],['sage','#a3b58c','🪴'],['fern green','#4f7942','🌿'],
  ['dark green','#136b30','🌲'],['forest green','#1c4f26','🌳'],['teal','#127d8e','🐬'],
  ['turquoise','#31c0c4','🐠'],['aqua','#6fd8d4','💦'],['seafoam','#a8d8c8','🫧'],
  ['sea green','#1d9e7a','🌊'],['emerald','#12a67a','💎'],['jade','#4aa583','🪷'],
  ['pine green','#14574e','🌲'],['blue','#1a4fdb','💧'],['royal blue','#2247b8','👑'],['cobalt','#3a62c8','🔷'],
  ['cerulean','#2a7fc4','🌊'],['sky blue','#63b8e8','☁️'],['powder blue','#cfe0f2','🩵'],['light blue','#8ca9ee','🩵'],
  ['cornflower','#6f92e0','🌸'],['denim','#4a6fa0','👖'],['steel blue','#5a7fa5','🔩'],
  ['dark blue','#152f77','🌌'],['navy','#10204f','⚓'],['indigo','#4535a8','🔮'],
  ['violet','#5d2ea3','🔮'],['periwinkle','#9aa8e8','🦋'],['slate blue','#4a5c7d','🗿'],
  ['midnight blue','#141c3a','🌙'],['purple','#7a2a91','🍇'],['amethyst','#9a6bc4','💎'],
  ['light purple','#b98ac6','🪻'],['lilac','#c3a3d8','🪻'],['lavender','#cdb4de','💜'],
  ['mauve','#a58399','🌫️'],['grape','#4e1f6b','🍇'],['dark purple','#2e1440','🟣'],['eggplant','#4a2352','🍆'],
  ['magenta','#c2185b','💐'],['fuchsia','#d6449b','💗'],['hot pink','#f0428c','💗'],
  ['orchid','#bd62c4','🌸'],['raspberry','#b0295c','🫐'],['plum','#6e2a55','🫐'],
  ['wine','#5e1f36','🍷'],['brown','#8a5228','🐻'],['light brown','#b5804f','🪵'],
  ['dark brown','#4f2f18','🌰'],['chocolate','#5e3a20','🍫'],['sienna','#8a4a2a','🧱'],
  ['copper','#b06a35','🥉'],['ochre','#b08030','🟫'],['clay','#a56a52','🏺'],['tan','#cda877','🥔'],
  ['sand','#ddc9a0','🏖️'],['beige','#e0d0ad','🍞'],['taupe','#8a7a68','🪨'],
  ['mud brown','#6b4a2a','🪱'],['olive brown','#6b5c2a','🍄'],['white','#fdfdfd','☁️'],
  ['ivory','#f5f2e8','🥚'],['silver','#d6d5d6','🥈'],['light gray','#c8c7c8','🌫️'],
  ['pewter','#8e9092','🔩'],['gray','#949394','🐘'],['slate','#6e7278','🗻'],
  ['dark gray','#5c5b5c','🪨'],['charcoal','#3a393a','⬛'],['black','#151515','🌑']
];
// Words a five-year-old already owns get pulled toward; the fancy ones only win
// when they're clearly, unmistakably right. The list above walks the 12-hue RYB
// wheel (red, vermilion, orange, amber, yellow, chartreuse, green, teal, blue,
// indigo, purple, magenta) with a tint, a shade and a muted tone for each, so
// there is always a distinct word waiting between any two paints.
var CORE = 'red blue yellow green orange purple pink brown gray white black'.split(' ');
var FAMILIAR = ('light blue,dark blue,light green,dark green,light pink,dark red,light purple,navy,teal,' +
  'turquoise,lime,gold,tan,silver,peach,mint,lavender,light gray,dark gray,dark brown,light brown,' +
  'cream,magenta,sky blue,light yellow,light orange,dark orange').split(',');
var ACHRO_SET = { white:1, black:1, 'gray':1, 'light gray':1, 'dark gray':1, silver:1, charcoal:1, slate:1 };

function rgbToLab(rgb) {
  function inv(u) { return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4); }
  var r = inv(rgb[0]), g = inv(rgb[1]), b = inv(rgb[2]);
  var X = (0.4124*r + 0.3576*g + 0.1805*b) / 0.95047;
  var Y = (0.2126*r + 0.7152*g + 0.0722*b);
  var Z = (0.0193*r + 0.1192*g + 0.9505*b) / 1.08883;
  function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
  var fx = f(X), fy = f(Y), fz = f(Z);
  return [116*fy - 16, 500*(fx - fy), 200*(fy - fz)];
}
var NAMED = NAMES.map(function (n) {
  var bonus = CORE.indexOf(n[0]) >= 0 ? 4 : (FAMILIAR.indexOf(n[0]) >= 0 ? 2 : 0);
  return { name: n[0], hex: n[1], emoji: n[2], lab: rgbToLab(hexToRgb(n[1])), bonus: bonus };
});
function deltaE(a, b) {
  return Math.sqrt((a[0]-b[0])*(a[0]-b[0]) + (a[1]-b[1])*(a[1]-b[1]) + (a[2]-b[2])*(a[2]-b[2]));
}
/* `banned` is the set of paint names that went into the mix. Mixing two different
   colours has to produce a third name, otherwise red + orange comes back "red" and
   she learns nothing from it, so those names are taken out of the running. */
function nameOf(rgb, banned) {
  var lab = rgbToLab(rgb), chroma = Math.sqrt(lab[1]*lab[1] + lab[2]*lab[2]);
  var best = null, bestScore = Infinity, fallback = NAMED[0], fallbackScore = Infinity;
  for (var i = 0; i < NAMED.length; i++) {
    var n = NAMED[i];
    var bonus = (ACHRO_SET[n.name] && chroma > 10) ? 0 : n.bonus;
    var score = deltaE(lab, n.lab) - bonus;
    if (score < fallbackScore) { fallbackScore = score; fallback = n; }
    if (banned && banned[n.name]) continue;
    if (score < bestScore) { bestScore = score; best = n; }
  }
  return best || fallback;
}

/* ----------------------------------------------------------- the missions */

var MISSIONS = [
  { id:'green',  label:'Make green',      hint:'two colors', hex:'#00a140' },
  { id:'orange', label:'Make orange',     hint:'two colors', hex:'#fa7a08' },
  { id:'purple', label:'Make purple',     hint:'two colors', hex:'#75218c' },
  { id:'pink',   label:'Make pink',       hint:'add white',  hex:'#f6a2ab' },
  { id:'ltblue', label:'Make light blue', hint:'add white',  hex:'#a3b9f1' },
  { id:'dkred',  label:'Make dark red',   hint:'add black',  hex:'#7d1320' },
  { id:'gray',   label:'Make gray',       hint:'two colors', hex:'#888788' },
  { id:'brown',  label:'Make brown',      hint:'try three!', hex:'#5c3b1c' },
  { id:'olive',  label:'Make olive',      hint:'add black',  hex:'#716510' }
];
MISSIONS.forEach(function (m) { m.lab = rgbToLab(hexToRgb(m.hex)); });

/* -------------------------------------------------------------- storage */

var K_ALBUM = 'colorlab.album.v1', K_MISSIONS = 'colorlab.missions.v1',
    K_SOUND = 'colorlab.sound.v1', K_MODE = 'colorlab.mode.v1';
function load(key, fallback) {
  try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch (e) { return fallback; }
}
function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }

var album = load(K_ALBUM, {});
var missionsDone = load(K_MISSIONS, {});
var soundOn = load(K_SOUND, true);
var MODES = [2, 3, 4];
function validMode(n) { return MODES.indexOf(n) >= 0 ? n : 3; }
var mode = validMode(load(K_MODE, 3));   // how many colours she can stack

/* ---------------------------------------------------------------- voice */
/* Pre-recorded clips, not live synthesis. iOS Safari hides its good voices from
   speechSynthesis, so the whole vocabulary is baked into voice/ by
   tools/generate-voice.py. speechSynthesis stays only as a fallback. */

var CLIP_GAP = 0.12;                 // seconds of air between stitched clips
var audioCtx = null, gainNode = null;
var buffers = {}, sources = [], playToken = 0;

function slugOf(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function paintClip(id) { return 'paints/' + id + '.m4a'; }
function uiClip(key) { return 'ui/' + key + '.m4a'; }
function resultClip(name) {
  return 'results/' + slugOf(name) + '-' + (Math.random() < 0.5 ? 0 : 1) + '.m4a';
}

function initAudio() {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    audioCtx = new AC();
    gainNode = audioCtx.createGain();
    gainNode.connect(audioCtx.destination);
  } catch (e) { audioCtx = null; }
}

/* After the iPad sleeps (or Siri, a call, an app switch) iOS leaves the context
   'interrupted' or 'suspended', and resume() often never comes back: the app stays
   silent until it is relaunched (Pixel Lab bug report, 2026-10-30). A fresh context
   made inside a real tap always starts, so a context that is not running is
   replaced, not resumed. Decoded clips are kept (an AudioBuffer plays on any
   context). Call this inside a real tap. */
function resumeAudio() {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!audioCtx || !AC || audioCtx.state === 'running') return;
  var old = audioCtx, next;
  try { next = new AC(); } catch (e) { return; }
  stopSources();
  audioCtx = next;
  gainNode = audioCtx.createGain();
  gainNode.connect(audioCtx.destination);
  try { old.close(); } catch (e) {}
  // a silent blip inside the tap is what actually unlocks iOS audio
  var blip = audioCtx.createBufferSource();
  blip.buffer = audioCtx.createBuffer(1, 1, 22050);
  blip.connect(audioCtx.destination);
  blip.start(0);
}

/* Outside a tap (the app coming back to the front): ask nicely, nothing more. */
function nudgeAudio() {
  if (!audioCtx || audioCtx.state === 'running') return;
  var p = audioCtx.resume();
  if (p && p.catch) p.catch(function () {});
}

function loadClip(rel) {
  if (Object.prototype.hasOwnProperty.call(buffers, rel)) return Promise.resolve(buffers[rel]);
  var ctx = audioCtx;
  return fetch('voice/' + rel).then(function (r) {
    if (!r.ok) throw new Error('missing');
    return r.arrayBuffer();
  }).then(function (raw) {
    return new Promise(function (resolve, reject) {
      ctx.decodeAudioData(raw, resolve, reject);   // callback form for older Safari
    });
  }).then(function (buf) {
    buffers[rel] = buf; return buf;
  }).catch(function () {
    if (ctx !== audioCtx) return loadClip(rel);   // replaced mid-decode: not a missing clip
    buffers[rel] = null; return null;
  });
}

function stopSources() {
  sources.forEach(function (s) { try { s.stop(); } catch (e) {} });
  sources = [];
}

function speakFallback(text) {
  if (!text || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 0.85; u.pitch = 1.15;
    speechSynthesis.speak(u);
  } catch (e) {}
}

/* Play a run of clips back to back. `text` is both the screen-reader line and
   the fallback if the clips cannot be loaded. */
function say(clips, text) {
  var live = document.getElementById('live');
  if (live && text) live.textContent = text;
  if (!soundOn) return;
  if (!audioCtx) { speakFallback(text); return; }
  nudgeAudio();

  var token = ++playToken;
  stopSources();
  Promise.all(clips.map(loadClip)).then(function (bufs) {
    if (token !== playToken) return;                 // a newer line took over
    if (!bufs.some(Boolean)) { speakFallback(text); return; }
    var t = audioCtx.currentTime + 0.04;
    bufs.forEach(function (buf) {
      if (!buf) return;
      var src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(gainNode);
      src.start(t);
      sources.push(src);
      t += buf.duration + CLIP_GAP;
    });
  });
}

/* Warm the cache in the background: the words she can tap first, then the rest. */
function preloadVoice() {
  if (!audioCtx) return;
  var urgent = PAINTS.map(function (p) { return paintClip(p.id); })
    .concat(['welcome', 'reset', 'sound-on', 'album', 'missions', 'mission-complete',
             'two-colors', 'three-colors', 'four-colors', 'pick-one-more'].map(uiClip));
  var rest = [];
  NAMES.forEach(function (n) {
    rest.push('results/' + slugOf(n[0]) + '-0.m4a', 'results/' + slugOf(n[0]) + '-1.m4a');
  });
  var queue = urgent.concat(rest), i = 0;
  (function next() {
    if (i >= queue.length) return;
    var batch = queue.slice(i, i + 6); i += 6;
    Promise.all(batch.map(loadClip)).then(function () { setTimeout(next, 30); });
  })();
}

/* ---------------------------------------------------------------- state */

var MAX_SLOTS = 4;
function emptySlots() { return [null, null, null, null]; }
var slots = emptySlots();   // paint ids
var current = null;               // { hex, name, emoji, ids }

var $ = function (id) { return document.getElementById(id); };
var els = {};

function filled() { return slots.slice(0, mode).filter(Boolean); }

/* The album stores nothing but paint ids and re-derives the rest through here, so
   renaming a colour updates every mix she has already found instead of stranding
   old entries under their old names. */
function mixFromIds(ids) {
  var rgb = mixPaints(ids.map(function (id) { return BY_ID[id]; }));
  // Same paint twice is not a mix, so it keeps its own name.
  var distinct = ids.filter(function (v, i) { return ids.indexOf(v) === i; });
  var banned = null;
  if (distinct.length > 1) {
    banned = {};
    distinct.forEach(function (id) { banned[BY_ID[id].name] = true; });
  }
  var n = nameOf(rgb, banned);
  return { hex: toHex(rgb), name: n.name, emoji: n.emoji, lab: rgbToLab(rgb), ids: ids.slice() };
}

function recompute() {
  var ids = filled();
  current = ids.length < 2 ? null : mixFromIds(ids);
}

function sentence() {
  if (!current) return '';
  var names = current.ids.map(function (id) { return BY_ID[id].name; });
  var distinct = names.filter(function (v, i) { return names.indexOf(v) === i; });
  if (distinct.length === 1) return 'Still ' + current.name + '!';
  var list = names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  return list + ' make ' + current.name + '!';
}

/* -------------------------------------------------------------- render */

function render() {
  slots.forEach(function (id, i) {
    var el = els.slots[i];
    if (id) {
      el.classList.add('filled');
      el.style.background = BY_ID[id].hex;
    } else {
      el.classList.remove('filled');
      el.style.background = '';
    }
  });

  els.bowl.style.backgroundColor = current ? current.hex : '';
  els.bowlHint.style.display = current ? 'none' : '';
  els.say.disabled = !current;

  if (current) {
    els.label.classList.remove('empty');
    els.emoji.textContent = current.emoji;
    els.name.textContent = current.name;
  } else {
    els.label.classList.add('empty');
    els.emoji.textContent = '';
    els.name.textContent = filled().length === 1 ? 'Pick one more!' : 'Tap two colors';
  }

  els.albumCount.textContent = Object.keys(album).length;
  els.missionCount.textContent = Object.keys(missionsDone).length;
}

function sparkle() {
  var pool = ['✨', '⭐', '💫', '🌟'];
  for (var i = 0; i < 7; i++) {
    var s = document.createElement('i');
    var a = (Math.PI * 2 * i) / 7 + Math.random() * 0.5;
    var d = 90 + Math.random() * 70;
    s.textContent = pool[i % pool.length];
    s.style.setProperty('--dx', Math.cos(a) * d + 'px');
    s.style.setProperty('--dy', Math.sin(a) * d + 'px');
    els.sparkles.appendChild(s);
    setTimeout(function (n) { return function () { n.remove(); }; }(s), 1000);
  }
}

function flyDrop(fromEl, toEl, hex) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
  var drop = document.createElement('div');
  drop.className = 'fly';
  drop.style.setProperty('--c', hex);
  drop.style.width = a.width + 'px';
  drop.style.height = a.height + 'px';
  drop.style.left = a.left + 'px';
  drop.style.top = a.top + 'px';
  els.fly.appendChild(drop);
  var dx = (b.left + b.width / 2) - (a.left + a.width / 2);
  var dy = (b.top + b.height / 2) - (a.top + a.height / 2);
  var scale = b.width / a.width;
  var anim = drop.animate(
    [{ transform: 'translate(0,0) scale(1)', opacity: 1 },
     { transform: 'translate(' + dx * 0.55 + 'px,' + (dy * 0.5 - 40) + 'px) scale(' + (scale * 1.1) + ')', opacity: 1, offset: 0.55 },
     { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')', opacity: 0.85 }],
    { duration: 380, easing: 'cubic-bezier(.4,.1,.3,1)' });
  anim.onfinish = function () { drop.remove(); };
}

/* --------------------------------------------------------------- actions */

function addPaint(id, sourceEl) {
  var slot = -1;
  for (var i = 0; i < mode; i++) { if (!slots[i]) { slot = i; break; } }
  if (slot === -1) { slots = emptySlots(); slots[0] = id; slot = 0; }   // full, so start fresh
  else slots[slot] = id;

  recompute();
  // Snapshot now: a fast tapper can fire again before the drop lands, and the
  // discovery must be banked even if the fanfare below gets superseded.
  var snap = current;
  var outcome = recordMix(snap);
  var target = els.slots[slot];

  // The last colour the recipe can hold gets the answer instead of its own name.
  var isFinal = filled().length >= mode;
  if (sourceEl) flyDrop(sourceEl, target, BY_ID[id].hex);
  if (!isFinal) say([paintClip(id)], BY_ID[id].name);

  setTimeout(function () {
    render();
    target.classList.remove('pop'); void target.offsetWidth; target.classList.add('pop');
    if (!snap || snap !== current) return;   // a newer tap already took over
    els.bowl.classList.remove('swirl'); void els.bowl.offsetWidth; els.bowl.classList.add('swirl');
    els.label.classList.remove('bounce'); void els.label.offsetWidth; els.label.classList.add('bounce');
    if (outcome.fresh || outcome.won.length) sparkle();
    if (isFinal) sayResult(snap, id, outcome.won.length > 0);
  }, sourceEl ? 340 : 0);
}

/* Bank a mix into the album and check it against the missions. */
function recordMix(mix) {
  if (!mix) return { fresh: false, won: [] };
  var key = mix.ids.slice().sort().join('+');
  var fresh = !album[key];
  if (fresh) {
    album[key] = { ids: mix.ids.slice() };
    save(K_ALBUM, album);
  }
  var won = [];
  MISSIONS.forEach(function (m) {
    if (!missionsDone[m.id] && deltaE(mix.lab, m.lab) < 20) { missionsDone[m.id] = true; won.push(m); }
  });
  if (won.length) save(K_MISSIONS, missionsDone);
  if (fresh || won.length) {
    els.albumCount.textContent = Object.keys(album).length;
    els.missionCount.textContent = Object.keys(missionsDone).length;
  }
  return { fresh: fresh, won: won };
}

function clearSlot(i) {
  if (!slots[i]) return;
  slots[i] = null;
  slots = slots.filter(Boolean).concat(emptySlots()).slice(0, MAX_SLOTS);
  recompute(); render();
}

/* The last colour of a recipe: name it like any other tap, then give the answer.
   Both go out as one run of clips so the second does not cut the first off. */
function sayResult(mix, finalId, won) {
  if (!mix) return;
  var clips = [];
  var text = '';
  if (finalId) { clips.push(paintClip(finalId)); text += BY_ID[finalId].name + '. '; }
  clips.push(resultClip(mix.name));
  text += "That's " + mix.name + '!';
  if (won) { clips.push(uiClip('mission-complete')); text += ' Mission complete!'; }
  say(clips, text);
}

/* The whole recipe read back: "Blue. Yellow. That's green!" This is what the
   Say it button does, and what replaying a mix from the album does. */
function sayMix(mix, won) {
  if (!mix) return;
  var clips = mix.ids.map(paintClip);
  clips.push(resultClip(mix.name));
  if (won) clips.push(uiClip('mission-complete'));
  say(clips, sentence() + (won ? ' Mission complete!' : ''));
}

function reset() {
  slots = emptySlots(); current = null;
  render();
  say([uiClip('reset')], "Let's start over!");
}

var MODE_WORDS = { 2: 'two', 3: 'three', 4: 'four' };

function setMode(next, announce) {
  mode = validMode(next);
  save(K_MODE, mode);
  document.body.setAttribute('data-mode', String(mode));
  // Paints in slots this mode hides would otherwise still count toward the mix.
  var dropped = false;
  for (var i = mode; i < MAX_SLOTS; i++) { if (slots[i]) { slots[i] = null; dropped = true; } }
  if (dropped) recompute();
  render();
  var word = MODE_WORDS[mode];
  if (announce) say([uiClip(word + '-colors')], word.charAt(0).toUpperCase() + word.slice(1) + ' colors!');
}

function loadRecipe(ids) {
  slots = emptySlots();
  ids.slice(0, MAX_SLOTS).forEach(function (id, i) { slots[i] = id; });
  if (ids.length > mode) setMode(ids.length, false);
  recompute(); recordMix(current); render();
  closeSheet();
  els.bowl.classList.remove('swirl'); void els.bowl.offsetWidth; els.bowl.classList.add('swirl');
  sayMix(current, false);
}

/* ---------------------------------------------------------------- sheets */

function openSheet(title, html, onClick) {
  els.sheetTitle.textContent = title;
  els.sheetBody.innerHTML = html;
  els.sheet.hidden = false;
  els.sheetBody.onclick = onClick || null;
}
function closeSheet() { els.sheet.hidden = true; els.sheetBody.onclick = null; }

function showAlbum() {
  var keys = Object.keys(album);
  var html;
  if (!keys.length) {
    html = '<p class="empty-note">No colors yet. Mix two paints and they will show up here!</p>';
  } else {
    var items = keys.map(function (k) { return album[k]; })
      .filter(function (e) { return e && e.ids && e.ids.length; })
      .map(function (e) { return mixFromIds(e.ids); });
    items.sort(function (a, b) {
      var la = rgbToLab(hexToRgb(a.hex)), lb = rgbToLab(hexToRgb(b.hex));
      return Math.atan2(la[2], la[1]) - Math.atan2(lb[2], lb[1]);
    });
    html = '<div class="found-grid">' + items.map(function (it) {
      var recipe = it.ids.map(function (id) { return BY_ID[id].name; }).join(' + ');
      return '<button class="found" data-ids="' + it.ids.join(',') + '">' +
        '<span class="fc" style="--c:' + it.hex + '"></span>' +
        '<span class="fn">' + it.emoji + ' ' + it.name + '</span>' +
        '<span class="fr">' + recipe + '</span></button>';
    }).join('') + '</div>';
  }
  openSheet('Colors I found (' + keys.length + ')', html, function (e) {
    var btn = e.target.closest ? e.target.closest('.found') : null;
    if (btn) loadRecipe(btn.dataset.ids.split(','));
  });
  say([uiClip('album')], 'Here are the colors you found!');
}

function showMissions() {
  var html = '<div class="mission-grid">' + MISSIONS.map(function (m) {
    var done = !!missionsDone[m.id];
    return '<div class="mission' + (done ? ' done' : '') + '">' +
      '<span class="mc" style="--c:' + m.hex + '"></span>' +
      '<span><span class="mt">' + m.label + '</span><br>' +
      '<span class="ms">' + (done ? '✓ found it!' : m.hint) + '</span></span></div>';
  }).join('') + '</div>';
  openSheet('Missions (' + Object.keys(missionsDone).length + ' of ' + MISSIONS.length + ')', html);
  say([uiClip('missions')], 'Can you make these colors?');
}

/* ------------------------------------------------------------------ boot */

function buildPalette() {
  els.palette.innerHTML = PAINTS.map(function (p) {
    var light = rgbToLab(hexToRgb(p.hex))[0] > 80;
    return '<button class="paint' + (light ? ' light' : '') + '" data-id="' + p.id + '">' +
      '<span class="chip" style="--c:' + p.hex + '"></span>' +
      '<span class="nm">' + p.name + '</span></button>';
  }).join('');
}

function init() {
  els = {
    slots: [].slice.call(document.querySelectorAll('.slot')),
    bowl: $('bowl'), bowlHint: $('bowl-hint'), label: $('label'),
    emoji: $('result-emoji'), name: $('result-name'), palette: $('palette'),
    sparkles: $('sparkles'), fly: $('fly-layer'), say: $('btn-say'),
    sheet: $('sheet'), sheetTitle: $('sheet-title'), sheetBody: $('sheet-body'),
    albumCount: $('album-count'), missionCount: $('mission-count'),
    soundBtn: $('btn-sound'), soundIcon: $('sound-icon')
  };

  buildPalette();
  var stamp = $('build');
  if (stamp) stamp.textContent = VERSION;

  els.palette.addEventListener('click', function (e) {
    var btn = e.target.closest('.paint');
    if (btn) addPaint(btn.dataset.id, btn.querySelector('.chip'));
  });
  els.slots.forEach(function (el, i) { el.addEventListener('click', function () { clearSlot(i); }); });
  [].forEach.call(document.querySelectorAll('.mode-opt'), function (el) {
    el.addEventListener('click', function () { setMode(+el.dataset.n, true); });
  });

  $('btn-reset').addEventListener('click', reset);
  els.say.addEventListener('click', function () { sayMix(current, false); });
  $('btn-album').addEventListener('click', showAlbum);
  $('btn-missions').addEventListener('click', showMissions);
  $('sheet-close').addEventListener('click', closeSheet);
  els.sheet.addEventListener('click', function (e) { if (e.target === els.sheet) closeSheet(); });

  els.soundBtn.addEventListener('click', function () {
    soundOn = !soundOn;
    save(K_SOUND, soundOn);
    els.soundBtn.setAttribute('aria-pressed', String(soundOn));
    els.soundIcon.textContent = soundOn ? '🔊' : '🔇';
    if (soundOn) say([uiClip('sound-on')], 'Sound on!');
    else {
      stopSources();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    }
  });
  els.soundBtn.setAttribute('aria-pressed', String(soundOn));
  els.soundIcon.textContent = soundOn ? '🔊' : '🔇';

  // iOS only lets speech start from inside a real tap, so the splash button unlocks it.
  $('btn-start').addEventListener('click', function () {
    $('splash').classList.add('gone');
    $('app').hidden = false;
    setTimeout(function () { $('splash').remove(); }, 500);
    initAudio();
    nudgeAudio();
    say([uiClip('welcome')], 'Tap two colors to mix them!');
    preloadVoice();
    render();
  });

  // Every kind of tap gets a chance to bring sound back (iOS trusts touchend and
  // click more than pointerdown for starting audio); coming back to the front only asks.
  ['pointerdown', 'touchend', 'click'].forEach(function (t) {
    document.addEventListener(t, resumeAudio, { capture: true, passive: true });
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) nudgeAudio(); });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  setMode(mode, false);
  render();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

if ('serviceWorker' in navigator) {
  // updateViaCache:'none' stops the browser serving a cached sw.js, which is how a
  // device can otherwise pin itself to an old build indefinitely.
  // No reload when a new worker takes over (removed in v1.7.2). The new worker
  // finishes installing, voice pack and all, a few seconds into the first launch
  // after a deploy, so the reload threw her back to the splash just after she
  // tapped "Let's mix!". Nothing needed it: the shell is network-first, so this
  // page is already running the new code. Creature Lab hit and fixed the same bug.
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then(function (reg) { reg.update(); })
      .catch(function () {});
  });
}
})();
