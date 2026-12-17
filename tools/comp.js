// Draws any frame of the film onto a canvas. tools/render.mjs steps through it to make the videos.
// Live shots come from generated footage; every word on the phone is drawn here so it stays readable.

const FPS = 24;
const TICK_GREY = '#8fa1ab', TICK_BLUE = '#5ccbff';
const FONT = '"Schibsted Grotesk", system-ui, sans-serif';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const ramp = (t, a, b) => ease((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const sway = (t, s) => Math.sin(t * 1.7 + s) * 0.6 + Math.sin(t * 2.9 + s * 2.3) * 0.4; // handheld drift, -1..1

// Film time of each edit. `clip`/`from`: footage and in-point. `x`: crop centre for the vertical cut.
const WIDE = [
  { end: 3, clip: '01', from: 0.4 },
  { end: 6.5, ticket: true },
  { end: 8.6, clip: '03', from: 0.2 },
  { end: 15.1, phone: 'plate-wide' },
  { end: 17, clip: '05', from: 1.2 },
  { end: 21.5, phone: 'plate-wide' },
  { end: 25.5, clip: '07', from: 0.3 },
  { end: 30, clip: '08', from: 0.2, endLineAt: 27 },
];
// `ui`: which moment of the chat the phone shows at the start of the edit, in film time.
const TALL = [
  { end: 2.2, clip: '01', from: 0.8, x: 0.29 },
  { end: 4.6, ticket: true, x: 0.525 },
  { end: 7.5, phone: 'plate-tall', ui: 11.2, blueAt: 6.8 },
  { end: 9, clip: '05', from: 1.2, x: 0.49 },
  { end: 12, phone: 'plate-tall', ui: 17.35, rate: 1.15 },
  { end: 15, clip: '08', from: 0.6, x: 0.57, endLineAt: 12.5 },
];
const TALL_CAPTIONS = [
  [0.3, 2.1, '3:07 a.m.'],
  [2.3, 4.5, 'The hour you find the mistake.'],
  [4.7, 6.7, 'And the hour nobody answers.'],
  [9.2, 11.7, 'Except now, you get an answer.'],
];

const img = {};
const load = src => img[src] ??= new Promise((ok, no) => {
  const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + src)); i.src = src;
});

// Turns the green screen transparent, so the hand and phone sit on top of the chat.
const keyed = {};
async function plate(name) {
  if (keyed[name]) return keyed[name];
  const i = await load(`/src/stills/${name}.png`);
  const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let n = 0; n < p.length; n += 4) {
    const top = Math.max(p[n], p[n + 2]), green = p[n + 1] - top;
    if (green > 8) { p[n + 3] = 255 * (1 - clamp((green - 8) / 60)); p[n + 1] = top; }
  }
  g.putImageData(d, 0, 0);
  return keyed[name] = c;
}

function cover(ctx, im, W, H, fx = 0.5, fy = 0.5, zoom = 1, dx = 0, dy = 0) {
  const s = Math.max(W / im.width, H / im.height) * zoom;
  const w = im.width * s, h = im.height * s;
  ctx.drawImage(im, clamp(W / 2 - w * fx + dx, W - w, 0), clamp(H / 2 - h * fy + dy, H - h, 0), w, h);
}

function ticks(ctx, x, y, s, color, count) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = color; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const one = o => { ctx.beginPath(); ctx.moveTo(o, 5.6); ctx.lineTo(o + 3.4, 9); ctx.lineTo(o + 10.4, 1); ctx.stroke(); };
  one(0);
  if (count > 1) { ctx.beginPath(); ctx.moveTo(6.4, 7.2); ctx.lineTo(8.2, 9); ctx.lineTo(15.2, 1); ctx.stroke(); }
  ctx.restore();
}

function wrap(ctx, text, max) {
  const out = []; let line = '';
  for (const w of text.split(' ')) {
    const next = line ? line + ' ' + w : w;
    if (ctx.measureText(next).width > max && line) { out.push(line); line = w; } else line = next;
  }
  return [...out, line];
}

const MESSAGE = 'My daughter’s name is spelt wrong on her ticket. We fly at 7.';
// The whole conversation, with the film time each piece appears.
const THREAD = [
  { at: 9.5, me: true, text: MESSAGE, time: '3:07' },
  { at: 17.6, text: 'Hi Arjun. I can fix that. Is it Meera, with two e’s?', time: '3:07' },
  { at: 18.7, me: true, text: 'Yes!', time: '3:08' },
  { at: 19.5, text: 'Done. Here’s her new boarding pass.', time: '3:09', pass: true },
];

// Draws the chat in a 528 x 1154 space, the size of the phone screen in the wide plate.
function chat(ctx, t, blueAt) {
  const W = 528, H = 1154, pad = 18, F = 29, LH = 38;
  ctx.fillStyle = '#0b141a'; ctx.fillRect(0, 0, W, H);

  const inputY = H - 84;
  ctx.font = `500 ${F}px ${FONT}`;
  let y = inputY - 22;
  const shown = THREAD.filter(m => t >= m.at);
  const typing = (t >= 17.05 && t < 17.6) || (t >= 19 && t < 19.5);
  if (typing) {
    y -= 58;
    ctx.fillStyle = '#202c33'; ctx.beginPath(); ctx.roundRect(pad, y, 104, 58, 18); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = 0.45 + 0.55 * Math.max(0, Math.sin(t * 9 - i * 0.9));
      ctx.fillStyle = '#c3ced4'; ctx.beginPath(); ctx.arc(pad + 30 + i * 22, y + 29, 6, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1; y -= 14;
  }
  for (const m of [...shown].reverse()) {
    const max = 388, lines = wrap(ctx, m.text, max);
    const meta = m.me ? 92 : 58;
    const last = ctx.measureText(lines.at(-1)).width;
    const inline = last + meta + 14 <= max;
    const bw = m.pass ? 430 : Math.max(...lines.map(l => ctx.measureText(l).width), inline ? last + meta + 14 : meta) + 36;
    const passH = m.pass ? 214 : 0;
    const bh = passH + lines.length * LH + (inline ? 0 : 26) + 26;
    const pop = ramp(t, m.at, m.at + 0.16);
    y -= bh * pop;
    const x = m.me ? W - pad - bw : pad;
    ctx.save(); ctx.globalAlpha = pop;
    ctx.fillStyle = m.me ? '#005c4b' : '#202c33';
    ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 18); ctx.fill();
    if (m.pass) {
      ctx.fillStyle = '#f3f1ea'; ctx.beginPath(); ctx.roundRect(x + 8, y + 8, bw - 16, passH - 6, 12); ctx.fill();
      const px = x + 28;
      ctx.fillStyle = '#5d666b'; ctx.font = `500 19px ${FONT}`; ctx.fillText('Passenger', px, y + 44);
      ctx.font = `700 36px ${FONT}`; ctx.fillStyle = '#14202a';
      ctx.fillText('MEERA SHARMA', px, y + 84);
      const a = ctx.measureText('ME').width, b = ctx.measureText('MEE').width;
      ctx.fillStyle = '#0a84bd'; ctx.fillRect(px + a, y + 92, b - a, 5); // the corrected letter
      [['From', 'BOM', 0], ['To', 'SIN', 130], ['Departs', '07:00', 250]].forEach(([k, v, o]) => {
        ctx.fillStyle = '#5d666b'; ctx.font = `500 19px ${FONT}`; ctx.fillText(k, px + o, y + 138);
        ctx.fillStyle = '#14202a'; ctx.font = `700 32px ${FONT}`; ctx.fillText(v, px + o, y + 174);
      });
      ctx.font = `500 ${F}px ${FONT}`;
    }
    ctx.fillStyle = '#e9edef';
    lines.forEach((l, i) => ctx.fillText(l, x + 18, y + passH + 42 + i * LH));
    const my = y + bh - 14;
    ctx.font = `500 20px ${FONT}`; ctx.fillStyle = m.me ? '#9cc4ba' : TICK_GREY;
    ctx.fillText(m.time, x + bw - (m.me ? 88 : 56), my);
    if (m.me) {
      const first = m.at < 10, blue = first ? t >= blueAt : t >= m.at + 0.25;
      ticks(ctx, x + bw - 42, my - 16, 1.7, blue ? TICK_BLUE : '#93aaa4', first && t < 11.2 ? 1 : 2);
      if (first) chat.tickAt = [x + bw - 30, my - 8];
    }
    ctx.font = `500 ${F}px ${FONT}`;
    ctx.restore();
    y -= 14 * pop;
  }

  // Header, drawn last so messages scroll beneath it.
  ctx.fillStyle = '#1f2c34'; ctx.fillRect(0, 0, W, 128);
  ctx.fillStyle = '#dfe8ec'; ctx.font = `600 21px ${FONT}`; ctx.fillText(t < 19.2 ? '3:07' : '3:09', 34, 38);
  ctx.fillStyle = '#2b5f7d'; ctx.beginPath(); ctx.arc(54, 86, 27, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); // Norhaven's made-up mark: a wing
  ctx.moveTo(40, 94); ctx.quadraticCurveTo(54, 92, 68, 74); ctx.stroke();
  ctx.fillStyle = '#e9edef'; ctx.font = `600 27px ${FONT}`; ctx.fillText('Norhaven Air', 96, 82);
  ctx.fillStyle = '#9fb0b8'; ctx.font = `500 20px ${FONT}`; ctx.fillText('Virtual assistant', 96, 110);

  // Input bar. The message types itself in between 8.6 and 9.4.
  ctx.fillStyle = '#0b141a'; ctx.fillRect(0, inputY - 12, W, 100);
  ctx.fillStyle = '#202c33'; ctx.beginPath(); ctx.roundRect(pad, inputY, W - 110, 62, 31); ctx.fill();
  const typed = t < 9.5 ? MESSAGE.slice(0, Math.round(mix(34, MESSAGE.length, clamp((t - 8.6) / 0.75)))) : '';
  ctx.save(); ctx.beginPath(); ctx.rect(pad + 20, inputY, W - 150, 62); ctx.clip();
  ctx.font = `500 26px ${FONT}`; ctx.fillStyle = typed ? '#e9edef' : '#8496a0';
  const tw = ctx.measureText(typed).width, room = W - 156;
  ctx.fillText(typed || 'Message', pad + 22 - Math.max(0, tw - room), inputY + 40);
  ctx.restore();
  ctx.fillStyle = '#00a884'; ctx.beginPath(); ctx.arc(W - 48, inputY + 31, 31 * (t > 9.38 && t < 9.55 ? 0.88 : 1), 0, 7); ctx.fill();
  ctx.fillStyle = '#0b141a'; ctx.beginPath(); ctx.moveTo(W - 60, inputY + 17); ctx.lineTo(W - 32, inputY + 31); ctx.lineTo(W - 60, inputY + 45); ctx.lineTo(W - 55, inputY + 31); ctx.fill();
}

async function phone(ctx, name, W, H, T, t, blueAt) {
  const p = await plate(name), tall = name === 'plate-tall';
  const scr = tall ? { x: 417, y: 500, w: 635 } : { x: 993, y: 111, w: 531 };
  const k = scr.w / 528;
  const base = Math.max(W / p.width, H / p.height);
  // Camera: hold on the message, lean in on the two ticks, then pull back for the replies.
  const lean = T < 16 ? ramp(T, 9.7, 13.2) : 0;
  chat.tickAt = [470, 1030];
  const res = lean > 0.2 ? 5 : 2; // sharper when the camera is close
  const ui = new OffscreenCanvas(528 * res, 1154 * res), u = ui.getContext('2d');
  u.scale(res, res); chat(u, T, blueAt);
  const [tx, ty] = chat.tickAt;
  const wideZoom = tall ? 1.42 : 1.95;
  const z = base * mix(wideZoom, tall ? 5.2 : 10.5, lean);
  const restY = T > 16 ? 800 : 880;
  const cx = mix(scr.x + scr.w / 2, scr.x + (tx - 34) * k, lean) + sway(t, 1) * 2.2;
  const cy = mix(scr.y + restY * k, scr.y + (ty - 16) * k + (tall ? H * 0.13 / z : 0), lean) + sway(t, 4) * 2.2;
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.rotate(sway(t, 2) * 0.0025);
  ctx.translate(-clamp(cx, W / 2 / z, p.width - W / 2 / z), -clamp(cy, H / 2 / z, p.height - H / 2 / z));
  ctx.filter = 'brightness(.92)';
  ctx.drawImage(ui, scr.x - 2, scr.y - 2, scr.w + 4, 1154 * k * (tall ? 1.009 : 1.003) + 4);
  ctx.filter = 'none';
  ctx.drawImage(p, 0, 0);
  ctx.restore();
}

// Sensor noise over the phone shots, so they sit next to the footage.
let noise;
function grain(ctx, W, H, f) {
  if (!noise) {
    noise = new OffscreenCanvas(512, 512); const g = noise.getContext('2d'), d = g.createImageData(512, 512);
    let s = 7; for (let i = 0; i < d.data.length; i += 4) { s = (s * 16807) % 2147483647; d.data[i] = d.data[i + 1] = d.data[i + 2] = s & 255; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  }
  ctx.save(); ctx.globalAlpha = 0.07; ctx.globalCompositeOperation = 'overlay';
  ctx.translate(-(f * 137 % 512), -(f * 211 % 512)); ctx.fillStyle = ctx.createPattern(noise, 'repeat');
  ctx.fillRect(0, 0, W + 512, H + 512); ctx.restore();
}

function endLine(ctx, W, H, k) {
  if (k <= 0) return;
  const tall = H > W;
  ctx.fillStyle = `rgba(8,13,18,${0.58 * k})`; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  const size = tall ? 104 : 88; ctx.font = `600 ${size}px ${FONT}`;
  const lines = tall ? ['Awake, so', 'you don’t', 'have to be.'] : ['Awake, so you don’t have to be.'];
  const y = H / 2 - (lines.length - 1) * size * 0.54;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y + i * size * 1.08));
  const by = y + (lines.length - 1) * size * 1.08 + (tall ? 110 : 92), sub = tall ? 40 : 34;
  ctx.font = `500 ${sub}px ${FONT}`; ctx.fillStyle = '#e4ebef';
  const s = 'Norhaven Air now answers on WhatsApp', w = ctx.measureText(s).width;
  ctx.fillText(s, W / 2 + 28, by);
  ticks(ctx, W / 2 - w / 2 - 34, by - sub * 0.72, sub / 14, TICK_BLUE, 2);
  ctx.restore();
}

function caption(ctx, W, H, text) {
  ctx.save(); ctx.font = `600 60px ${FONT}`; ctx.textAlign = 'center';
  const lines = wrap(ctx, text, W * 0.8), y = H * 0.8;
  lines.forEach((l, i) => {
    const w = ctx.measureText(l).width;
    ctx.fillStyle = 'rgba(8,13,18,.72)'; ctx.beginPath(); ctx.roundRect(W / 2 - w / 2 - 22, y - 56 + i * 80, w + 44, 78, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(l, W / 2, y + i * 80);
  });
  ctx.restore();
}

async function drawFrame(ctx, f, tall) {
  const { width: W, height: H } = ctx.canvas, t = f / FPS, edits = tall ? TALL : WIDE;
  const i = edits.findIndex(e => t < e.end - 1e-6), e = edits[i], start = i ? edits[i - 1].end : 0;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (e.clip) {
    const n = Math.floor((t - start + e.from) * FPS) + 1;
    cover(ctx, await load(`/src/video/${e.clip}/${String(n).padStart(4, '0')}.jpg`), W, H, tall ? e.x : 0.5);
  } else if (e.ticket) {
    const k = ease((t - start) / (e.end - start));
    cover(ctx, await load('/src/stills/02.png'), W, H, tall ? e.x : 0.53, 0.46, mix(tall ? 1 : 1.3, tall ? 1.05 : 1.48, k), sway(t, 0) * 5, sway(t, 3) * 5);
    grain(ctx, W, H, f);
  } else {
    const T = tall ? e.ui + (t - start) * (e.rate ?? 1) : t;
    await phone(ctx, e.phone, W, H, T, t, e.blueAt ? e.ui + e.blueAt - start : 14);
    grain(ctx, W, H, f);
  }
  if (e.endLineAt) endLine(ctx, W, H, ramp(t, e.endLineAt, e.endLineAt + 0.5));
  if (tall) { const c = TALL_CAPTIONS.find(c => t >= c[0] && t < c[1]); if (c) caption(ctx, W, H, c[2]); }
  const open = ramp(t, 0, 0.35); if (open < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - open})`; ctx.fillRect(0, 0, W, H); }
}

window.frame = async (f, tall) => {
  const c = window.cv ??= document.createElement('canvas');
  const [w, h] = tall ? [1080, 1920] : [1920, 1080];
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  await Promise.all([500, 600, 700].map(x => document.fonts.load(`${x} 30px "Schibsted Grotesk"`)));
  await drawFrame(c.getContext('2d'), f, tall);
  return c.toDataURL('image/jpeg', 0.95).slice(23);
};
