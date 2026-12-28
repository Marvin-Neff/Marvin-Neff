import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';
import { sampleData, streaks, toHundred } from './stats.mjs';

const here = (path) => new URL(path, import.meta.url);
const config = JSON.parse(await readFile(here('config.json')));
const data = await readFile(here('data/github.json'), 'utf8').then(JSON.parse, (error) => {
  if (error.code !== 'ENOENT') throw error;
  return sampleData();
});

const THEMES = {
  light: {
    card: '#FAFAFA', border: '#DEDEDE', text: '#111111', muted: '#666666', tile: '#F0F0F0',
    levels: ['#E8E8E8', '#C6C6C6', '#8E8E8E', '#333333', '#0A0A0A'], accent: '#111111',
  },
  dark: {
    card: '#0C0C0C', border: '#2A2A2A', text: '#FAFAFA', muted: '#9A9A9A', tile: '#161616',
    levels: ['#1E1E1E', '#444444', '#7A7A7A', '#D0D0D0', '#FFFFFF'], accent: '#FFFFFF',
  },
};
const LOOP = 13; // seconds: build, hold until 90 %, clear
const fonts = Object.fromEntries(
  await Promise.all([400, 700].map(async (weight) => [
    weight,
    await readFile(here(`node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${weight}-normal.woff2`)),
  ])),
);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const range = (n) => Array.from({ length: n }, (_, i) => i);
const number = (n) => n.toLocaleString('de-DE');
const day = (date, options) => new Date(date).toLocaleDateString('de-DE', { timeZone: 'UTC', ...options });
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
function randomizer(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const HIDDEN = {
  pop: 'opacity:0;transform:scale(0)',
  fade: 'opacity:0',
  drop: 'opacity:0;transform:translateY(-40px)',
  flip: 'opacity:0;transform:scaleX(0)',
  grow: 'transform:scaleY(0)',
};

class Card {
  constructor(theme, width, height, label) {
    Object.assign(this, { theme, width, height, label, body: '', css: new Map(), chars: { 400: '', 700: '' } });
  }
  // Class that hides an element until `start` seconds, then builds it in.
  in(kind, start, duration = 0.35) {
    const from = Math.round(start * 20) / 20;
    const name = `${kind}${Math.round(from * 20)}`;
    const shown = 'opacity:1;transform:none';
    this.css.set(name, [
      `@keyframes ${name}{0%,${((from / LOOP) * 100).toFixed(2)}%{${HIDDEN[kind]}}${(((from + duration) / LOOP) * 100).toFixed(2)}%,90%{${shown}}94%,to{${HIDDEN[kind]}}}`,
      `.${name}{animation-name:${name}}`,
    ]);
    return `a ${name}`;
  }
  // Custom loop for the few effects that are not a simple build-in.
  loop(name, frames) {
    this.css.set(name, [`@keyframes ${name}{${frames}}`, `.${name}{animation-name:${name}}`]);
    return `a ${name}`;
  }
  add(svg) {
    this.body += svg;
  }
  square(x, y, size, fill, cls = '', extra = '') {
    this.add(`<rect x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" width="${size}" height="${size}" rx="${+(size * 0.16).toFixed(1)}" fill="${fill}"${cls && ` class="${cls}"`}${extra}/>`);
  }
  text(x, y, value, { size = 20, weight = 400, fill = this.theme.text, anchor = 'start', cls = '' } = {}) {
    this.chars[weight] += value;
    this.add(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${cls && ` class="${cls}"`}>${esc(value)}</text>`);
  }
  title(name, command) {
    this.square(38, 28, 13, this.theme.accent);
    this.text(61, 42, name, { weight: 700 });
    this.text(61 + (name.length + 1) * 12, 42, command, { size: 16, fill: this.theme.muted });
  }
  sampleLabel() {
    if (data.sample) this.text(this.width - 38, 42, 'Beispieldaten', { size: 16, fill: this.theme.muted, anchor: 'end' });
  }
  async toString() {
    let faces = '';
    for (const [weight, chars] of Object.entries(this.chars)) {
      if (!chars) continue;
      const font = await subsetFont(fonts[weight], chars, { targetFormat: 'woff2' });
      faces += `@font-face{font-family:JBM;font-weight:${weight};src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2")}`;
    }
    const rules = [...this.css.values()];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.width} ${this.height}" width="${this.width}" height="${this.height}" role="img" aria-label="${esc(this.label)}"><style>${faces}text{font-family:JBM,ui-monospace,monospace;white-space:pre}${rules.map((r) => r[0]).join('')}@media (prefers-reduced-motion:no-preference){.a{animation-duration:${LOOP}s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.22,1,.36,1);transform-box:fill-box;transform-origin:center}${rules.map((r) => r[1]).join('')}}.top{transform-origin:top}</style><rect x="1" y="1" width="${this.width - 2}" height="${this.height - 2}" rx="18" fill="${this.theme.card}" stroke="${this.theme.border}" stroke-width="2"/>${this.body}</svg>\n`;
  }
}

// Not in simple-icons.
const LINE_ICONS = {
  email: 'M3 5h18v14H3zM3 6l9 7 9-7',
  linkedin: 'M3 3h18v18H3zM8 11v6M8 7.5v.1M12 17v-6M12 14c0-4 5-4 5 0v3',
  playwright: 'M2 5c3 1.4 6 1.4 9 0v7c0 3-2 5-4.5 5S2 15 2 12zM4.6 9h.8M7.7 9h.8M4.6 12.4c1 1.1 2.9 1.1 3.9 0M14 8c2.7 1 5.3 1 8 0v7c0 3-2 5-4.5 5-1.7 0-3.2-.9-4-2.400M16 12h.8M19.2 12h.8M16 16.600c1-1.1 3-1.1 4 0',
  t3code: 'M2 6h9M6.5 6v12M14 6h7.500l-4.7 5c3 0 5.2 1.2 5.2 3.600S20 18.3 17.7 18.300c-1.7 0-3-.5-4.2-1.5',
  fallback: 'M3 4h18v16H3zM7 9l3 3-3 3M12 15h5',
};
function icon(card, slug, x, y, size) {
  const brand = simpleIcons[`si${slug[0].toUpperCase()}${slug.slice(1)}`];
  const at = `transform="translate(${x} ${y}) scale(${size / 24})"`;
  if (!brand) {
    card.add(`<path ${at} d="${LINE_ICONS[slug] ?? LINE_ICONS.fallback}" fill="none" stroke="${card.theme.text}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`);
    return;
  }
  card.add(`<path ${at} d="${brand.path}" fill="${card.theme.text}"/>`);
}

const FONT_5X7 = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01111 10000 10000 10000 10000 10000 01111', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10011 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '111 010 010 010 010 010 111', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 11001 10101 10011 10011 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
};

// 40x40 tones from 0 (dark) to 6 (light); -1 is the plain background.
async function portrait() {
  const { left, top, size } = config.avatarCrop;
  const S = 160, N = 40;
  const image = sharp(await readFile(here('avatar.jpg'))).extract({ left, top, width: size, height: size }).resize(S, S);
  const colour = await image.clone().removeAlpha().raw().toBuffer();
  const grey = await image.clone().greyscale().clahe({ width: 80, height: 80, maxSlope: 2 }).sharpen({ sigma: 2, m1: 2, m2: 4 }).toColourspace('b-w').raw().toBuffer();
  const near = (i) => Math.hypot(...[0, 1, 2].map((c) => colour[i * 3 + c] - colour[c])) < 34;
  const background = new Uint8Array(S * S);
  const queue = range(S).flatMap((i) => [i, i * S, i * S + S - 1]);
  while (queue.length) {
    const i = queue.pop();
    if (background[i] || !near(i)) continue;
    background[i] = 1;
    if (i % S) queue.push(i - 1);
    if (i % S < S - 1) queue.push(i + 1);
    if (i >= S) queue.push(i - S);
    if (i < S * (S - 1)) queue.push(i + S);
  }
  const cells = range(N * N).map((cell) => {
    const pixels = range(16).map((p) => (Math.floor(cell / N) * 4 + Math.floor(p / 4)) * S + (cell % N) * 4 + (p % 4));
    const inside = pixels.filter((p) => !background[p]);
    return inside.length < 8 ? null : inside.reduce((sum, p) => sum + grey[p], 0) / inside.length;
  });
  const sorted = cells.filter((v) => v !== null).sort((a, b) => a - b);
  const [lo, hi] = [sorted[Math.floor(sorted.length * 0.03)], sorted[Math.floor(sorted.length * 0.97)]];
  return cells.map((v) => (v === null ? -1 : Math.max(0, Math.min(6, Math.floor(((v - lo) / (hi - lo)) * 7)))));
}
const face = await portrait();

function header(theme, mode) {
  const card = new Card(theme, 1280, 420, `${config.name}, ${config.role}`);
  const shades = range(7).map((i) => {
    const t = (i / 6) * 3;
    const from = Math.min(2, Math.floor(t));
    return mix(theme.levels[from + 1], theme.levels[from + 2], t - from);
  });
  face.forEach((tone, i) => {
    const [col, row] = [i % 40, Math.floor(i / 40)];
    const [x, y] = [47 + col * 9.2, 26 + row * 9.2];
    card.square(x, y, 7.8, theme.levels[0]);
    if (tone < 0) return;
    card.square(x, y, 7.8, shades[mode === 'dark' ? tone : 6 - tone], card.in('pop', 0.2 + (39 - row) * 0.05 + (col % 4) * 0.05));
  });

  const letters = [...config.name.toUpperCase()].map((c) => {
    if (!FONT_5X7[c]) throw new Error(`Kein Pixel-Buchstabe für „${c}“ in config.name`);
    return FONT_5X7[c].split(' ');
  });
  const lit = range(7).map((row) => letters.map((l) => l[row]).join('0'));
  const cols = lit[0].length + 2, rows = 11;
  const pitch = Math.min(28, 758 / cols), size = +(pitch * 0.86).toFixed(1);
  const [left, top] = [474, 166 - (rows * pitch) / 2];
  const random = randomizer(42);
  let clip = '';
  for (const i of range(rows * cols)) {
    const [col, row] = [i % cols, Math.floor(i / cols)];
    const [x, y] = [left + col * pitch, top + row * pitch];
    const on = lit[row - 2]?.[col - 1] === '1';
    const start = 1.6 + col * 0.05;
    card.square(x, y, size, theme.levels[0]);
    const level = random() < 0.45 ? 0 : Math.ceil(random() * 3);
    if (level) {
      const pct = (s) => ((s / LOOP) * 100).toFixed(2);
      const fadeOut = card.loop(`noise${col}`, `0%,${pct(0.2 + col * 0.01)}%{opacity:0}${pct(0.6 + col * 0.01)}%,${pct(start)}%{opacity:.8}${pct(start + 0.4)}%,to{opacity:0}`);
      card.square(x, y, size, theme.levels[level], fadeOut, ' opacity="0"');
    }
    if (on) {
      card.square(x, y, size, theme.levels[3], card.in('pop', start));
      clip += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size}" height="${size}" rx="3"/>`;
    }
  }
  const sweep = card.loop('sweep', `0%,32%{transform:none;opacity:0}33%{opacity:.6}46%{transform:translateX(960px);opacity:.6}47%,to{transform:translateX(960px);opacity:0}`);
  card.add(`<defs><clipPath id="n">${clip}</clipPath><linearGradient id="s"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><g clip-path="url(#n)"><rect x="290" y="${top}" width="180" height="${rows * pitch}" fill="url(#s)" opacity="0" class="${sweep}"/></g>`);
  card.text(474, 336, config.role, { size: 23, weight: 700, cls: card.in('fade', 3) });
  if (config.location) {
    card.square(475, 360, 11, theme.accent, card.in('pop', 3.3));
    card.text(496, 371, config.location, { size: 17, fill: theme.muted, cls: card.in('fade', 3.3) });
  }
  return card;
}

function about(theme) {
  const card = new Card(theme, 1280, 92 + config.about.length * 46, `Über mich: ${config.about.map((c) => c.message).join('; ')}`);
  card.title('about', 'git log --graph');
  const y = (i) => 96 + i * 46;
  card.add(`<rect x="55" y="${y(0)}" width="3" height="${y(config.about.length - 1) - y(0)}" fill="${theme.accent}" class="${card.in('grow', 0.2, 2.6)} top"/>`);
  config.about.forEach(({ message, date }, i) => {
    const start = 0.3 + i * 0.4;
    const pop = card.in('pop', start), fade = card.in('fade', start + 0.1);
    if (i) card.square(48, y(i) - 8, 17, theme.accent, pop);
    else card.square(49, y(i) - 8, 15, theme.card, pop, ` stroke="${theme.accent}" stroke-width="3"`);
    card.text(91, y(i) + 6, createHash('sha1').update(message + date).digest('hex').slice(0, 7), { size: 18, fill: theme.muted, cls: fade });
    if (!i) card.text(178, y(i) + 6, '(HEAD -> main)', { size: 18, weight: 700, fill: theme.accent, cls: fade });
    card.text(i ? 178 : 340, y(i) + 6, message, { size: 18, cls: fade });
    card.text(1233, y(i) + 6, date, { size: 16, fill: theme.muted, anchor: 'end', cls: fade });
  });
  return card;
}

function stack(theme) {
  const total = config.stack.length;
  const columns = total > 8 ? Math.min(8, Math.ceil(total / 2)) : total;
  const card = new Card(theme, 1280, 82 + Math.ceil(total / columns) * 144, `Stack: ${config.stack.map((s) => s.name).join(', ')}`);
  card.title('stack', `ls ~/stack | wc -l  ${config.stack.length}`);
  config.stack.forEach(({ name, icon: slug }, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, total - row * columns);
    const [x, y] = [645 - inRow * 72 + (i % columns) * 144, 74 + row * 144];
    card.add(`<g class="${card.in('flip', 0.3 + i * 0.12, 0.45)}"><rect x="${x}" y="${y}" width="134" height="134" rx="14" fill="${theme.tile}" stroke="${theme.border}" stroke-width="2"/>`);
    icon(card, slug, x + 45, y + 28, 44);
    card.text(x + 67, y + 108, name, { size: 16, weight: 700, anchor: 'middle' });
    card.add('</g>');
  });
  return card;
}

function stats(theme) {
  const towers = [
    ['Commits', data.commits], ['PRs', data.pullRequests], ['Issues', data.issues], ['Stars', data.stars], ['Repos', data.repos],
  ];
  const card = new Card(theme, 630, 400, `Statistik: ${towers.map(([l, v]) => `${number(v)} ${l}`).join(', ')}`);
  card.title('stats', 'git shortlog -sn');
  card.sampleLabel();
  const max = Math.max(...towers.map(([, v]) => v), 1);
  towers.forEach(([label, value], i) => {
    const x = 48 + i * 112;
    const blocks = Math.max(value ? 1 : 0, Math.round((Math.log10(value + 1) / Math.log10(max + 1)) * 8));
    card.square(x + 31, 325, 24, theme.levels[0]);
    card.square(x + 3, 325, 24, theme.levels[0]);
    card.square(x + 59, 325, 24, theme.levels[0]);
    for (const b of range(blocks)) {
      for (const c of range(3)) {
        card.square(x + 3 + c * 28, 325 - b * 28, 24, theme.levels[1 + Math.floor((b / 8) * 4)], card.in('drop', 0.3 + i * 0.15 + b * 0.2 + c * 0.05));
      }
    }
    card.text(x + 43, 325 - Math.max(blocks - 1, 0) * 28 - 14, number(value), { size: 22, weight: 700, anchor: 'middle', cls: card.in('fade', 0.5 + i * 0.15 + blocks * 0.2) });
    card.text(x + 43, 374, label, { size: 16, fill: theme.muted, anchor: 'middle' });
  });
  return card;
}

function languages(theme) {
  const top = data.languages.slice(0, 6);
  const rest = data.languages.slice(6).reduce((sum, l) => sum + l.size, 0);
  const shares = toHundred(rest ? [...top, { name: 'Andere', color: theme.muted, size: rest }] : top);
  const card = new Card(theme, 630, 400, shares.length ? `Sprachen: ${shares.map((l) => `${l.name} ${l.squares} %`).join(', ')}` : 'Sprachen: noch kein öffentlicher Code');
  card.title('languages', '1 Quadrat = 1 %');
  card.sampleLabel();
  const colours = shares.flatMap((l) => Array(l.squares).fill(l.color));
  for (const i of range(100)) {
    const [x, y] = [42 + (i % 10) * 30, 76 + Math.floor(i / 10) * 30];
    card.square(x, y, 26, theme.levels[0]);
    if (colours[i]) card.square(x, y, 26, colours[i], card.in('pop', 0.3 + i * 0.03));
  }
  if (!shares.length) {
    card.text(374, 210, 'Noch kein', { size: 18, fill: theme.muted });
    card.text(374, 236, 'öffentlicher Code', { size: 18, fill: theme.muted });
  }
  let filled = 0;
  shares.forEach((l, i) => {
    const cls = card.in('fade', 0.3 + filled * 0.03);
    filled += l.squares;
    card.square(374, 88 + i * 42, 16, l.color, cls);
    card.text(402, 102 + i * 42, l.name, { size: 18, cls });
    card.text(592, 102 + i * 42, l.squares ? `${l.squares} %` : '< 1 %', { size: 18, fill: theme.muted, anchor: 'end', cls });
  });
  return card;
}

function streak(theme) {
  const { longest, current } = streaks(data.days);
  const card = new Card(theme, 1280, 262, `${number(data.total)} Beiträge im letzten Jahr, aktuelle Serie (Tage): ${current.length}, längste Serie (Tage): ${longest.length}`);
  card.title('streak', 'git log --since="1 year ago"');
  card.sampleLabel();
  const offset = new Date(data.days[0].date).getUTCDay();
  const inStreak = data.days.filter((d) => longest.start && d.date >= longest.start && d.date <= longest.end);
  const highlights = [];
  data.days.forEach((d, i) => {
    const [week, weekday] = [Math.floor((i + offset) / 7), (i + offset) % 7];
    const [x, y] = [42 + week * 16, 106 + weekday * 16];
    if (d.date.endsWith('-01') && week < 52) card.text(x, 94, day(d.date, { month: 'short' }), { size: 14, fill: theme.muted });
    card.square(x, y, 13, theme.levels[0]);
    if (d.level) card.square(x, y, 13, theme.levels[d.level], card.in('pop', 0.2 + week * 0.03 + weekday * 0.03));
    const nth = inStreak.indexOf(d);
    if (nth >= 0) highlights.push([x, y, nth]);
  });
  const step = Math.min(0.15, 2 / Math.max(inStreak.length, 1));
  for (const [x, y, nth] of highlights) card.square(x, y, 13, 'none', card.in('pop', 2.4 + nth * step), ` stroke="${theme.text}" stroke-width="2.5"`);

  const short = (d) => day(d, { day: 'numeric', month: 'short' });
  const span = (s) => (s.length > 1 ? `${short(s.start)} – ${short(s.end)}` : s.length ? short(s.start) : 'keine');
  const days = (n) => (n === 1 ? 'Tag' : 'Tage');
  [
    [number(data.total), 'Beiträge', 'im letzten Jahr'],
    [number(current.length), `${days(current.length)} aktuelle Serie`, span(current)],
    [number(longest.length), `${days(longest.length)} längste Serie`, span(longest)],
  ].forEach(([value, label, detail], i) => {
    const y = 104 + i * 58, cls = card.in('fade', 0.5 + i * 0.9);
    card.text(1004, y + 8, value, { size: 30, weight: 700, fill: i === 2 ? theme.accent : theme.text, anchor: 'end', cls });
    card.text(1020, y - 3, label, { size: 17, cls });
    card.text(1020, y + 18, detail, { size: 15, fill: theme.muted, cls });
  });
  return card;
}

function projectsHeading(theme) {
  const card = new Card(theme, 1280, 72, 'Projekte');
  card.title('projects', 'ls ~/projects');
  for (const i of range(24)) card.square(862 + i * 16, 29, 13, mix(theme.levels[1], theme.accent, i / 23), card.in('pop', 0.2 + i * 0.05));
  return card;
}

function wrap(text, width) {
  const lines = [''];
  for (const word of text.split(' ')) {
    if (`${lines.at(-1)} ${word}`.length > width) lines.push(word);
    else lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim();
  }
  return lines;
}

function project(theme, { name, description, language, color, tags }) {
  const card = new Card(theme, 630, 236, `${name}: ${description}`);
  card.square(38, 34, 17, theme.accent, card.in('pop', 0.2));
  card.text(68, 50, name, { size: 24, weight: 700, cls: card.in('fade', 0.3) });
  wrap(description, 48).forEach((line, i) => card.text(38, 92 + i * 29, line, { size: 19, fill: theme.muted, cls: card.in('fade', 0.6 + i * 0.2) }));
  card.square(38, 188, 16, color, card.in('pop', 1.2));
  card.text(64, 202, language, { size: 17, cls: card.in('fade', 1.2) });
  let right = 592;
  tags.toReversed().forEach((tag, i) => {
    const width = tag.length * 9 + 22;
    right -= width;
    card.add(`<g class="${card.in('pop', 1.4 + (tags.length - i) * 0.15)}"><rect x="${right}" y="180" width="${width}" height="32" rx="7" fill="${theme.levels[0]}"/>`);
    card.text(right + width / 2, 201, tag, { size: 15, anchor: 'middle' });
    card.add('</g>');
    right -= 8;
  });
  return card;
}

function link(theme, { name, icon: slug }) {
  const card = new Card(theme, 300, 84, name);
  const left = (300 - 30 - 14 - name.length * 12) / 2;
  card.add(`<g class="${card.in('pop', 0.3)}">`);
  icon(card, slug, left, 27, 30);
  card.add('</g>');
  card.text(left + 44, 49, name, { weight: 700, cls: card.in('fade', 0.5) });
  return card;
}

function footer(theme) {
  const card = new Card(theme, 1280, 160, 'git push origin main: Everything up-to-date');
  card.text(38, 48, '$', { fill: theme.accent, weight: 700, cls: card.in('fade', 0.1) });
  card.text(62, 48, 'git push origin main', { weight: 700, cls: card.in('fade', 0.2) });
  for (const i of range(60)) {
    card.square(38 + i * 20.1, 72, 17, theme.levels[0]);
    card.square(38 + i * 20.1, 72, 17, mix(theme.levels[2], theme.accent, i / 59), card.in('pop', 0.6 + i * 0.04));
  }
  card.text(38, 128, 'Everything up-to-date', { size: 18, fill: theme.muted, cls: card.in('fade', 3.2) });
  return card;
}

const links = config.links.filter((l) => l.url);
const cards = [
  ['header', '100%', header],
  ['about', '100%', about],
  ['stack', '100%', stack],
  ['stats', '49%', stats],
  ['languages', '49%', languages],
  ['streak', '100%', streak],
  ...(config.projects.length ? [['projects', '100%', projectsHeading]] : []),
  ...config.projects.map((p, i) => [`project-${i + 1}`, '49%', (theme) => project(theme, p), p.url]),
  ...links.map((l) => [`link-${l.icon}`, '23%', (theme) => link(theme, l), l.url]),
  ['footer', '100%', footer],
];

await rm(here('cards/'), { recursive: true, force: true });
await mkdir(here('cards/'), { recursive: true });
let readme = '<!-- Erzeugt von profile/render.mjs. Inhalte in profile/config.json ändern. -->\n<div align="center">\n\n';
let preview = { light: '', dark: '' };
let previousWidth = '100%';
for (const [name, width, draw, url] of cards) {
  let alt;
  for (const mode of ['light', 'dark']) {
    const card = draw(THEMES[mode], mode);
    alt = esc(card.label);
    await writeFile(here(`cards/${name}-${mode}.svg`), await card.toString());
    preview[mode] += `<img src="cards/${name}-${mode}.svg" width="${width}" alt="${alt}">\n`;
  }
  const picture = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${alt}"></picture>`;
  // Same-width neighbours stay in one paragraph so they sit side by side.
  if (width !== previousWidth) readme += '\n';
  previousWidth = width;
  readme += `${url ? `<a href="${esc(url)}">${picture}</a>` : picture}\n`;
}
await writeFile(here('../README.md'), `${readme}\n</div>\n`);
await writeFile(here('preview.html'), `<!doctype html><html lang="de"><meta charset="utf-8"><title>Vorschau</title><style>body{margin:0;font:16px/1.5 system-ui}section{padding:32px 0}div{width:846px;max-width:calc(100% - 32px);margin:auto;text-align:center}img{max-width:100%;vertical-align:middle}</style><section style="background:#0d1117"><div>${preview.dark}</div></section><section style="background:#fff"><div>${preview.light}</div></section></html>\n`);
console.log(`${cards.length * 2} Karten gezeichnet${data.sample ? ' (mit Beispieldaten)' : ''}.`);
