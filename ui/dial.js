import { clockTime } from './base.js';
import { isNight } from '../shared/outlook.mjs';

const gradients = `
  <linearGradient id="rim" x2=".72" y2="1">
    <stop stop-color="#ffffff"/><stop offset=".24" stop-color="#adc6d8"/>
    <stop offset=".43" stop-color="#fafdff"/><stop offset=".76" stop-color="#b6cfde"/><stop offset="1" stop-color="#f9fdff"/>
  </linearGradient>
  <linearGradient id="rim-shadow" x2=".58" y2="1">
    <stop stop-color="#7799b2"/><stop offset=".46" stop-color="#dceefa"/><stop offset=".81" stop-color="#7d9eb2"/><stop offset="1" stop-color="white"/>
  </linearGradient>
  <radialGradient id="sky" cx=".5" cy=".87" r=".86">
    <stop stop-color="#fcfeff"/><stop offset=".45" stop-color="#d2f1ff"/><stop offset=".9" stop-color="#90d4fa"/><stop offset="1" stop-color="#77bde6"/>
  </radialGradient>
  <radialGradient id="twilight" cx=".42" cy="1" r="1">
    <stop stop-color="#e1defc"/><stop offset=".38" stop-color="#86afe4"/><stop offset=".73" stop-color="#426ba6"/><stop offset="1" stop-color="#203b6b"/>
  </radialGradient>
  <radialGradient id="overcast" cx=".55" cy=".97" r="1">
    <stop stop-color="#effaff"/><stop offset=".56" stop-color="#a1c4db"/><stop offset="1" stop-color="#608bad"/>
  </radialGradient>
  <radialGradient id="sol" cx=".35" cy=".18" r=".88">
    <stop stop-color="#fffade"/><stop offset=".35" stop-color="#ffdf63"/>
    <stop offset=".8" stop-color="#ffac20"/><stop offset=".98" stop-color="#f99215"/><stop offset="1" stop-color="#ffdf72"/>
  </radialGradient>
  <linearGradient id="luna" x2=".4" y2="1">
    <stop stop-color="#fff"/><stop offset=".44" stop-color="#fff6ce"/><stop offset=".94" stop-color="#f8cd76"/><stop offset="1" stop-color="#ffe8b0"/>
  </linearGradient>
  <linearGradient id="cumulus" x1=".32" y1=".12" x2=".52" y2="1">
    <stop stop-color="white"/><stop offset=".48" stop-color="#f2fbff"/><stop offset=".87" stop-color="#c3ddf0"/><stop offset="1" stop-color="#a8c6de"/>
  </linearGradient>
  <linearGradient id="feather" x2=".38" y2="1">
    <stop stop-color="#fff"/><stop offset="1" stop-color="#fbfdff" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="drop" x2=".6" y2="1">
    <stop stop-color="#6feaff"/><stop offset="1" stop-color="#1975d9"/>
  </linearGradient>
  <path id="vapor" d="M155 297a44 44 0 0 1-5-88 67 67 0 0 1 128-8 50 50 0 1 1 15 96Z"/>
  <path id="spark" d="M0-11 Q1-2 9 0Q1 1 0 11 Q-1 1-9 0 Q-1-2 0-11" fill="white"/>
  <filter id="halo" x="-100%" y="-100%" width="300%" height="300%">
    <feGaussianBlur stdDeviation="14"/>
  </filter>
  <filter id="soft" x="-40%" y="-40%" width="180%" height="200%">
    <feDropShadow dx="1" dy="7" stdDeviation="6" flood-color="#304670" flood-opacity=".26"/>
  </filter>
  <clipPath id="face"><circle cx="230" cy="230" r="158"/></clipPath>`;
const stars = [
  [127, 158, 0.53],
  [152, 139, 0.28],
  [168, 179, 0.28],
  [219, 118, 0.5],
  [293, 142, 0.8],
  [312, 161, 0.29],
  [266, 188, 0.6],
  [341, 215, 0.44],
  [112, 221, 0.3],
  [193, 119, 0.16],
  [320, 202, 0.16],
  [139, 255, 0.46],
  [294, 91, 0.2],
  [265, 146, 0.24],
  [284, 248, 0.26],
  [256, 167, 0.16],
  [228, 193, 0.19],
  [339, 171, 0.18],
  [182, 221, 0.2],
]
  .map(([x, y, k]) => `<use href="#spark" transform="translate(${x} ${y}) scale(${k})"/>`)
  .join('');
const moon = `<path d="M252 120 A79 79 0 1 0 327 238 Q272 249 246 205 Q223 165 252 120Z"
  fill="url(#luna)" stroke="#fffae6" stroke-width="2"/>`;
const sun = `<circle cx="230" cy="220" r="87" fill="#ffffdd" filter="url(#halo)" opacity=".91"/>
  <circle cx="230" cy="220" r="76" fill="url(#sol)" stroke="#fff5bf" stroke-width="3"/>`;
const cloud = `<use href="#vapor" fill="url(#cumulus)" stroke="url(#feather)" stroke-width="3.4"/>
  <path d="M150 211 A44 44 0 0 1 194 243 Q175 216 148 216 Q125 219 114 241 A43 43 0 0 1 150 211" fill="url(#feather)"/>
  <path d="M151 207 A67 67 0 0 1 275 198 Q255 159 217 164 Q169 165 151 207" fill="url(#feather)"/>
  <path d="M243 232 A49 49 0 0 1 339 236 Q320 191 275 207 Q257 212 243 232" fill="url(#feather)"/>`;

function scene(row) {
  const condition = row?.condition || '';
  const missing = !condition || condition === '暂无';
  const night = isNight(row);
  const clear = condition === '晴';
  const wet = /雨|雪|降水/.test(condition);
  const covered = !clear && !/晴|多云/.test(condition);
  const sky = night ? 'twilight' : covered ? 'overcast' : 'sky';
  const symbol = night ? moon : sun;
  const flakes = Array.from({ length: 5 }, (_, i) => {
    const snow = condition.includes('雪') && (!condition.includes('雨') || i % 2);
    if (i === 2 && condition.includes('雷'))
      return '<path d="m230 253-17 38h14l-9 31 35-45h-16l11-24Z" fill="#ffd044" stroke="#fff4a8" stroke-width="2"/>';
    return snow
      ? `<path transform="translate(${165 + i * 33} ${285 + (i % 2) * 21})" d="M0-9V9M-8-4.5 8 4.5M-8 4.5 8-4.5" stroke="white" stroke-width="4.5" stroke-linecap="round"/>`
      : `<path transform="translate(${170 + i * 33} ${274 + (i % 2) * 16})" d="M0 0Q-13 13-11 21 A6 6 0 0 0 1 20Z" fill="url(#drop)" stroke="#cdf5ff" stroke-width="1.4"/>`;
  }).join('');
  return `<g clip-path="url(#face)">
    <circle cx="230" cy="230" r="159" fill="url(#${sky})"/>
    ${night && !covered ? stars : ''}
    <path d="M65 295Q120 256 189 306T395 260V401H65" fill="#fff" opacity=".13"/>
    <path d="M45 318Q144 261 227 311T405 293V406H45" fill="#fff" opacity=".18"/>
    <g filter="url(#soft)">
      ${
        missing
          ? '<path d="M178 230H282" stroke="white" stroke-width="15" stroke-linecap="round"/>'
          : clear
            ? symbol
            : `<g transform="translate(${night ? -3 : 48} ${wet ? 7 : 24}) scale(.74)">${!covered ? symbol : ''}</g>
          ${covered ? `<g opacity=".55" transform="translate(99 40) scale(.73)">${cloud}</g>` : ''}
          <g transform="translate(5 ${wet ? -38 : covered ? 0 : 19})">${cloud}</g>
          ${wet ? flakes : ''}
          ${condition.includes('雾') ? '<path d="M148 311H294 M177 327H275" stroke="white" stroke-linecap="round" stroke-width="7"/>' : ''}`
      }
    </g>
  </g>`;
}

const ticks = Array.from(
  { length: 120 },
  (_, i) =>
    `<path transform="rotate(${3 * i} 230 230)" d="M230 20v${i % 5 ? 6 : 13}" stroke="currentColor" opacity="${i % 5 ? 0.46 : 0.9}" stroke-width="${i % 5 ? 1 : 2.3}"/>`
).join('');
const numbers = [
  [230, 48, '00'],
  [412, 230, '06'],
  [230, 412, '12'],
  [48, 230, '18'],
]
  .map(
    ([x, y, t]) =>
      `<text x="${x}" y="${y}" dy="5" text-anchor="middle" fill="currentColor" font-size="15" font-weight="600">${t}</text>`
  )
  .join('');

export function dialFace(row, time) {
  const angle = Number(clockTime(time).slice(0, 2)) * 15;
  return `<svg viewBox="0 0 460 460" aria-hidden="true" focusable="false">
    <defs>${gradients}</defs>
    <circle cx="230" cy="230" r="218" stroke="currentColor" stroke-opacity=".14" stroke-width="4" fill="none"/>
    <circle cx="230" cy="230" r="218" stroke="var(--accent)" stroke-linecap="round" stroke-width="4" fill="none"
      stroke-dasharray="${angle} 360" pathLength="360" transform="rotate(-90 230 230)"/>
    ${ticks}${numbers}
    <circle cx="230" cy="230" r="167" fill="url(#rim)" stroke="url(#rim-shadow)" stroke-width="1.6" filter="url(#soft)"/>
    <circle cx="230" cy="230" r="162" fill="url(#rim-shadow)" stroke="white" stroke-width="1"/>
    ${scene(row)}
    <circle cx="230" cy="230" r="157" stroke="#1f475c" stroke-opacity=".16" stroke-width="2" fill="none"/>
    <g transform="rotate(${angle} 230 230)">
      <circle cx="230" cy="12" r="8" fill="var(--accent)" stroke="var(--surface)" stroke-width="3"/>
    </g>
  </svg>`;
}

export function bindDial(dial, getRows, choose) {
  function pick(e) {
    const rect = dial.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    if (Math.hypot(x, y) < 0.07) return;
    const hour = (Math.round((Math.atan2(x, -y) * 12) / Math.PI) + 24) % 24;
    const row = getRows().find((r) => Number(clockTime(r.time).slice(0, 2)) === hour);
    if (row) choose(row.time);
  }
  dial.onpointerdown = (e) => {
    if (e.button || !getRows().length) return;
    dial.setPointerCapture(e.pointerId);
    pick(e);
  };
  dial.onpointermove = (e) => {
    if (dial.hasPointerCapture(e.pointerId)) pick(e);
  };
  dial.onkeydown = (e) => {
    const rows = getRows();
    const offsets = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
    if (!rows.length || !(Object.hasOwn(offsets, e.key) || ['Home', 'End'].includes(e.key))) return;
    e.preventDefault();
    const at = Number(dial.getAttribute('aria-valuenow'));
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : at + offsets[e.key];
    choose(rows[Math.max(0, Math.min(next, rows.length - 1))].time);
  };
}
