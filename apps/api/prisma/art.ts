/** Original top-down dish illustrations, generated as SVG so the demo ships no third-party photos. */
export type Art =
  | 'kofta' | 'kebab' | 'chicken' | 'mixgrill' | 'burger' | 'fries' | 'koshari' | 'salad' | 'tahina' | 'rice' | 'soup'
  | 'molokhia' | 'sandwich' | 'liver' | 'juice' | 'cola' | 'tea' | 'coffee' | 'latte' | 'omali' | 'konafa' | 'icecream' | 'cake' | 'pizza' | 'combo';

export interface Mood { bg: string; bg2: string; plate: string; rim: string }
export const WARM: Mood = { bg: '#E9D3AE', bg2: '#C99A62', plate: '#FFF8EC', rim: '#D9432F' };
export const NIGHT: Mood = { bg: '#2A2135', bg2: '#0E0B14', plate: '#EDE6DA', rim: '#C9A24B' };

function rng(seed: number) {
  let s = seed * 2654435761 % 4294967296 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const n = (x: number) => Math.round(x * 10) / 10;

export function dishSvg(kind: Art, seed: number, mood: Mood, juice = '#F59E2B'): string {
  const r = rng(seed + 7);
  const out: string[] = [];
  const el = (s: string) => out.push(s);
  const disc = (cx: number, cy: number, rad: number, fill: string, extra = '') =>
    el(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(rad)}" fill="${fill}" ${extra}/>`);
  const oval = (cx: number, cy: number, rx: number, ry: number, rot: number, fill: string, extra = '') =>
    el(`<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" transform="rotate(${n(rot)} ${n(cx)} ${n(cy)})" fill="${fill}" ${extra}/>`);
  const box = (x: number, y: number, w: number, h: number, rad: number, fill: string, rot = 0, extra = '') =>
    el(`<rect x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${rad}" fill="${fill}" transform="rotate(${n(rot)} ${n(x)} ${n(y)})" ${extra}/>`);
  const scatter = (count: number, cx: number, cy: number, spread: number, draw: (x: number, y: number) => void) => {
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * spread;
      draw(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
  };
  const herbs = (cx: number, cy: number, spread: number, count = 26) =>
    scatter(count, cx, cy, spread, (x, y) => oval(x, y, 7, 3.5, r() * 180, r() > 0.5 ? '#3F7D3A' : '#66A14A'));
  const tomato = (x: number, y: number, s = 30) => {
    disc(x, y, s, '#C9362A'); disc(x, y, s * 0.72, '#E85A45');
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28; oval(x + Math.cos(a) * s * 0.4, y + Math.sin(a) * s * 0.4, s * 0.16, s * 0.1, a * 57, '#F7C9A0'); }
  };
  const cucumber = (x: number, y: number, s = 26) => { disc(x, y, s, '#3E7A39'); disc(x, y, s * 0.8, '#CFE6A8'); disc(x, y, s * 0.35, '#B7D68B'); };
  const onionRing = (x: number, y: number, s = 30) =>
    el(`<circle cx="${n(x)}" cy="${n(y)}" r="${s}" fill="none" stroke="#EBD7E8" stroke-width="7"/><circle cx="${n(x)}" cy="${n(y)}" r="${s - 8}" fill="none" stroke="#B978AE" stroke-width="3"/>`);
  const plate = (rad = 250) => {
    disc(410, 318, rad + 6, '#000', 'opacity="0.22" filter="url(#blur)"');
    disc(400, 300, rad, mood.plate);
    el(`<circle cx="400" cy="300" r="${rad - 14}" fill="none" stroke="${mood.rim}" stroke-width="6" stroke-dasharray="2 14" stroke-linecap="round"/>`);
    disc(400, 300, rad - 34, '#000', 'opacity="0.04"');
  };
  const skewer = (cx: number, cy: number, len: number, rot: number, cube: boolean) => {
    el(`<g transform="rotate(${rot} ${cx} ${cy})">`);
    box(cx, cy, len + 90, 6, 3, '#B98A55');
    for (let i = 0; i < 5; i++) {
      const x = cx - len / 2 + (len / 4) * i;
      if (cube) {
        box(x, cy, 62, 60, 16, '#7B3F22', (r() - 0.5) * 20); box(x - 6, cy - 8, 36, 26, 10, '#9A5530');
        box(x + 8, cy + 6, 8, 40, 4, '#4A2314', 35);
      } else {
        oval(x, cy, 42, 30, (r() - 0.5) * 8, '#7A3D20'); oval(x - 4, cy - 8, 30, 14, 0, '#A15E34');
        box(x, cy, 6, 46, 3, '#432012', 20);
      }
    }
    el('</g>');
  };
  const glass = (liquid: string, foam?: string) => {
    disc(415, 320, 190, '#000', 'opacity="0.25" filter="url(#blur)"');
    disc(400, 300, 185, mood.plate, 'opacity="0.35"'); disc(400, 300, 160, '#ffffff', 'opacity="0.35"');
    disc(400, 300, 142, liquid); if (foam) disc(400, 300, 118, foam);
    el(`<path d="M300 240 Q340 180 420 172" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" opacity="0.6"/>`);
  };
  const cup = (liquid: string) => {
    plate(230); box(590, 300, 90, 54, 27, mood.plate, 0, `stroke="${mood.rim}" stroke-width="5"`);
    disc(400, 300, 152, mood.plate, `stroke="${mood.rim}" stroke-width="8"`); disc(400, 300, 126, liquid);
  };

  switch (kind) {
    case 'kofta': plate(); skewer(400, 245, 250, -12, false); skewer(400, 350, 250, -12, false); tomato(255, 420); onionRing(560, 180); herbs(540, 420, 60); break;
    case 'kebab': plate(); skewer(400, 250, 260, 14, true); skewer(400, 355, 260, 14, true); tomato(555, 200); cucumber(245, 390); herbs(250, 190, 55); break;
    case 'mixgrill': plate(265); skewer(380, 215, 220, -8, false); skewer(400, 300, 220, -8, true); oval(430, 395, 110, 58, -8, '#C4742F'); for (let i = 0; i < 4; i++) box(375 + i * 36, 395, 9, 70, 4, '#7A3D20', 30); herbs(215, 405, 45); tomato(590, 250, 26); break;
    case 'chicken': plate(); oval(385, 290, 150, 118, -25, '#B9652A'); oval(372, 270, 118, 86, -25, '#D88A3B'); oval(520, 385, 62, 30, 35, '#B9652A'); disc(560, 412, 15, '#F4E3C8'); for (let i = 0; i < 5; i++) box(300 + i * 44, 285, 10, 110, 5, '#7C3F18', 35); herbs(260, 410, 55); tomato(545, 190); break;
    case 'burger': plate(); oval(400, 305, 165, 158, 0, '#4F8A34'); disc(400, 298, 150, '#C9362A'); disc(398, 292, 140, '#5A2C17'); box(398, 290, 230, 220, 40, '#F2B233', 12); disc(400, 284, 132, '#C87F33'); disc(385, 265, 105, '#E09C48'); scatter(34, 395, 270, 95, (x, y) => oval(x, y, 7, 4, r() * 180, '#FBE9C4')); break;
    case 'fries': plate(225); for (let i = 0; i < 48; i++) { const x = 290 + r() * 220, y = 200 + r() * 200; box(x, y, 118, 19, 6, r() > 0.4 ? '#F1B83C' : '#E39B22', r() * 180, 'stroke="#C47F12" stroke-width="2"'); } disc(545, 405, 46, mood.plate); disc(545, 405, 34, '#B52B1E'); break;
    case 'koshari': plate(); disc(400, 300, 182, '#E8CFA0'); scatter(260, 400, 300, 172, (x, y) => oval(x, y, 9, 3.5, r() * 180, ['#F3E2B8', '#8A5A34', '#FBF0D2', '#6E4526'][Math.floor(r() * 4)]!)); scatter(40, 400, 300, 120, (x, y) => disc(x, y, 8, '#D9B46A')); oval(400, 295, 90, 72, 0, '#B8331F', 'opacity="0.94"'); scatter(34, 400, 292, 85, (x, y) => oval(x, y, 15, 5, r() * 180, '#7A3D14')); break;
    case 'salad': plate(230); scatter(60, 400, 300, 150, (x, y) => oval(x, y, 34, 17, r() * 180, r() > 0.5 ? '#5B9A3F' : '#86BD52')); for (let i = 0; i < 7; i++) tomato(330 + r() * 150, 230 + r() * 140, 22); for (let i = 0; i < 6; i++) cucumber(330 + r() * 150, 235 + r() * 140, 22); onionRing(420, 320, 34); break;
    case 'tahina': plate(215); disc(400, 300, 155, '#D9BE87'); disc(400, 300, 138, '#EBD7A8'); el('<path d="M320 300c10-60 110-75 140-20s-30 95-75 70-20-75 30-55" fill="none" stroke="#C9A867" stroke-width="12" stroke-linecap="round"/>'); disc(420, 300, 24, '#8DA036', 'opacity="0.85"'); herbs(400, 250, 70, 14); break;
    case 'rice': plate(230); disc(400, 300, 160, '#F6EFDD'); scatter(380, 400, 300, 152, (x, y) => oval(x, y, 8, 3, r() * 180, r() > 0.6 ? '#C9A25E' : '#FFFDF4')); herbs(400, 300, 80, 9); break;
    case 'soup': plate(235); disc(400, 300, 178, mood.rim); disc(400, 300, 156, '#D9822B'); disc(380, 280, 100, '#E99B3C', 'opacity="0.7"'); herbs(400, 300, 100, 20); el('<path d="M330 330q70 45 140-5" fill="none" stroke="#FBE6C4" stroke-width="10" stroke-linecap="round" opacity="0.8"/>'); break;
    case 'molokhia': plate(235); disc(400, 300, 178, '#9C5B34'); disc(400, 300, 156, '#3F5F24'); disc(385, 282, 105, '#52752E', 'opacity="0.8"'); scatter(30, 400, 300, 135, (x, y) => oval(x, y, 9, 6, r() * 180, '#EBD9A6')); break;
    case 'sandwich': plate(); for (const dy of [-70, 70]) { oval(400, 300 + dy, 200, 62, -14, '#D99A4E'); oval(400, 292 + dy, 180, 42, -14, '#EBB76B'); scatter(34, 400, 295 + dy, 70, (x, y) => oval(x + (x - 400) * 1.2, y - (x - 400) * 0.25, 17, 8, r() * 180, ['#7A3D20', '#5B9A3F', '#C9362A', '#F4E3C8'][Math.floor(r() * 4)]!)); } break;
    case 'liver': plate(); scatter(46, 400, 300, 140, (x, y) => box(x, y, 52, 34, 14, r() > 0.5 ? '#5A2A1C' : '#73392A', r() * 180)); scatter(18, 400, 300, 150, (x, y) => oval(x, y, 34, 7, r() * 180, r() > 0.5 ? '#4F8A34' : '#C9362A')); break;
    case 'juice': glass(juice); disc(498, 205, 52, '#F4C542'); disc(498, 205, 42, juice); for (let i = 0; i < 6; i++) box(498, 205, 3, 82, 1, '#FCEFC0', i * 30); box(340, 260, 20, 240, 10, mood.rim, 38); herbs(365, 340, 45, 9); break;
    case 'cola': glass('#3A1A10'); scatter(7, 400, 300, 80, (x, y) => box(x, y, 66, 66, 14, '#fff', r() * 90, 'opacity="0.35"')); scatter(60, 400, 300, 130, (x, y) => disc(x, y, 3 + r() * 4, '#fff', 'opacity="0.5"')); box(470, 210, 22, 250, 10, '#D9432F', 42); break;
    case 'tea': cup('#A4481A'); herbs(400, 300, 70, 12); break;
    case 'coffee': cup('#3B2014'); disc(400, 300, 96, '#6A3F24', 'opacity="0.8"'); scatter(30, 400, 300, 90, (x, y) => disc(x, y, 3 + r() * 4, '#9A6B45')); break;
    case 'latte': cup('#B5793F'); el('<path d="M400 385c-85-50-92-130-45-150 25-10 45 12 45 30 0-18 20-40 45-30 47 20 40 100-45 150z" fill="#F6E7CF"/><path d="M400 240v150" stroke="#B5793F" stroke-width="6"/>'); break;
    case 'omali': plate(235); disc(400, 300, 178, '#7C3F22'); disc(400, 300, 154, '#EFD29A'); scatter(36, 400, 300, 130, (x, y) => box(x, y, 52, 40, 8, r() > 0.5 ? '#E2AE5C' : '#F7E2B4', r() * 180)); scatter(44, 400, 300, 130, (x, y) => oval(x, y, 7, 4, r() * 180, r() > 0.5 ? '#7BA04A' : '#8B5A2B')); break;
    case 'konafa': plate(235); disc(400, 300, 170, '#C9781E'); scatter(340, 400, 300, 162, (x, y) => box(x, y, 24, 3.5, 2, r() > 0.5 ? '#F2A93B' : '#DD8A20', r() * 180)); disc(400, 300, 62, '#FFF6E4'); scatter(60, 400, 300, 56, (x, y) => disc(x, y, 5, '#8DAE4B')); break;
    case 'icecream': plate(215); disc(355, 285, 82, '#F3D9A4'); disc(455, 290, 80, '#E98BA0'); disc(405, 365, 78, '#7A4A32'); disc(385, 260, 22, '#fff', 'opacity="0.35"'); herbs(405, 230, 30, 5); break;
    case 'cake': plate(230); el('<path d="M400 140 L545 420 Q400 470 255 420Z" fill="#6B3A26"/><path d="M400 170 L522 404 Q400 442 278 404Z" fill="#8A4B30"/>'); disc(400, 310, 34, '#C9362A'); disc(390, 300, 9, '#fff', 'opacity="0.5"'); scatter(24, 400, 345, 60, (x, y) => box(x, y, 16, 5, 2, '#F2C56B', r() * 180)); break;
    case 'pizza': plate(260); disc(400, 300, 215, '#D99A4E'); disc(400, 300, 188, '#C9462A'); disc(400, 300, 176, '#F4C95D'); scatter(11, 400, 300, 140, (x, y) => { disc(x, y, 27, '#A82F20'); disc(x - 5, y - 6, 9, '#C9462A'); }); herbs(400, 300, 150, 30); for (let i = 0; i < 4; i++) box(400, 300, 4, 430, 2, '#B87A35', i * 45, 'opacity="0.7"'); break;
    case 'combo': plate(268); oval(315, 270, 112, 106, 0, '#4F8A34'); disc(315, 265, 98, '#C87F33'); disc(303, 250, 76, '#E09C48'); scatter(20, 310, 252, 65, (x, y) => oval(x, y, 6, 3, r() * 180, '#FBE9C4')); for (let i = 0; i < 26; i++) box(490 + r() * 90, 220 + r() * 110, 90, 15, 5, '#F1B83C', 60 + r() * 60, 'stroke="#C47F12" stroke-width="2"'); disc(455, 430, 75, mood.plate, `stroke="${mood.rim}" stroke-width="8"`); disc(455, 430, 57, '#3A1A10'); box(490, 390, 13, 100, 6, '#D9432F', 40); break;
  }
  const weave = Array.from({ length: 16 }, (_, i) => `<path d="M0 ${i * 40 + 8}H800" stroke="#fff" stroke-width="1" opacity="0.05"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice"><defs><radialGradient id="bg" cx="0.4" cy="0.35" r="0.9"><stop offset="0" stop-color="${mood.bg}"/><stop offset="1" stop-color="${mood.bg2}"/></radialGradient><filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter></defs><rect width="800" height="600" fill="url(#bg)"/>${weave}${out.join('')}</svg>`;
}
