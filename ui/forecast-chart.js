import { $, fmtNum, clockTime, isoDay, md, validText, HOUR } from './base.js';

export const metrics = { temp: ['气温', '℃'], rain: ['降水', 'mm'], wind: ['风速', 'm/s'] };
export function chart(el, rows, metric, selection, select) {
  el.onpointermove = el.onpointerleave = el.onkeydown = el.onclick = null;
  const drawn = rows.filter((r) => Number.isFinite(r[metric]));
  if (!drawn.length) {
    el.innerHTML = '<div class="loading">这个时间段暂无所选要素</div>';
    el.removeAttribute('tabindex');
    el.removeAttribute('aria-label');
    select(null);
    return;
  }
  const width = Math.max(240, el.clientWidth || 650),
    height = 155,
    L = 34,
    R = 12,
    T = 21,
    B = 36;
  const vals = drawn.map((r) => r[metric]);
  let lo = Math.min(...vals),
    hi = Math.max(...vals);
  if (metric !== 'temp') lo = 0;
  const span = Math.max(hi - lo, metric === 'temp' ? 3 : metric === 'rain' ? 0.5 : 1);
  lo = metric === 'temp' ? Math.floor(lo - span * 0.12) : 0;
  hi = Math.max(hi + span * 0.12, lo + span);
  const a = Date.parse(rows[0].time),
    z = Date.parse(rows.at(-1).time);
  const xx = (t) => L + ((Date.parse(t) - a) / Math.max(HOUR, z - a)) * (width - L - R),
    yy = (v) => T + ((hi - v) / (hi - lo)) * (height - B - T);
  const traces = [];
  for (const row of drawn) {
    const last = traces.at(-1)?.at(-1);
    if (!last || Date.parse(row.time) - Date.parse(last.time) !== HOUR) traces.push([]);
    traces.at(-1).push(row);
  }
  const line = traces
    .map((part) => {
      const x1 = xx(part[0].time),
        x2 = xx(part.at(-1).time);
      const stroke = metric === 'temp' ? 'var(--accent)' : 'var(--good)';
      if (part.length === 1)
        return `<circle cx="${x1}" cy="${yy(part[0][metric])}" r="3" fill="${stroke}"/>`;
      const d = part
        .map((r, i) => (i ? 'L' : 'M') + xx(r.time).toFixed(1) + ',' + yy(r[metric]).toFixed(1))
        .join(' ');
      return `<path d="${d} L${x2},${height - B} L${x1},${height - B} Z" fill="url(#chart-fill)"/><path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>`;
    })
    .join('');
  const grid = [0, 0.5, 1]
    .map((k) => {
      const v = lo + k * (hi - lo),
        y = yy(v);
      return `<path d="M${L},${y}H${width - R}" stroke="var(--chart-grid)" stroke-dasharray="3 4"/><text x="0" y="${y + 4}">${fmtNum(v, metric === 'rain' ? 1 : 0)}</text>`;
    })
    .join('');
  const tickCount = Math.min(7, rows.length, Math.max(2, Math.floor((width - L - R) / 72) + 1));
  const ticks = [
    ...new Set(
      Array.from({ length: tickCount }, (_, i) =>
        Math.round((i * (rows.length - 1)) / (tickCount - 1 || 1))
      )
    ),
  ]
    .map(
      (k, i, all) =>
        `<text x="${xx(rows[k].time)}" y="${height - 18}" text-anchor="${i === 0 ? 'start' : i === all.length - 1 ? 'end' : 'middle'}">${clockTime(rows[k].time)}${!i || isoDay(rows[k].time) !== isoDay(rows[all[i - 1]].time) ? `<tspan x="${xx(rows[k].time)}" dy="14">${md(rows[k].time)}</tspan>` : ''}</text>`
    )
    .join('');
  const fill =
    metric === 'rain'
      ? drawn
          .map(
            (r) =>
              `<rect x="${xx(r.time) - 2.5}" y="${yy(r.rain)}" width="5" height="${height - B - yy(r.rain)}" rx="1.5" fill="var(--accent)"/>`
          )
          .join('')
      : line;
  el.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${metrics[metric][0]}变化曲线"><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${metric === 'temp' ? 'var(--primary)' : 'var(--good)'}" stop-opacity=".28"/><stop offset="1" stop-color="var(--surface)" stop-opacity=".1"/></linearGradient></defs>${grid}${fill}${ticks}<g class="chart-marker"></g></svg><div class="chart-readout"></div>`;
  const display = (i) => {
    const r = rows[i],
      v = r[metric];
    if (v == null) {
      $('.chart-marker', el).replaceChildren();
      $('.chart-readout', el).textContent = validText(r.time) + '　缺测';
      return;
    }
    const x = xx(r.time),
      y = yy(v);
    $('.chart-marker', el).innerHTML =
      `<path d="M${x} ${T}V${height - B}" stroke="var(--muted)" stroke-dasharray="3 3"/><circle cx="${x}" cy="${y}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>`;
    $('.chart-readout', el).textContent =
      validText(r.time) +
      '　' +
      fmtNum(v, metric === 'temp' ? 0 : 1) +
      ' ' +
      metrics[metric][1] +
      (metric === 'rain' ? ' / ' + r.interval + '小时' : '');
  };
  let selected = rows.findIndex((r) => r.time === selection);
  if (selected < 0) selected = 0;
  let pinned = selected;
  display(selected);
  select(rows[pinned]);
  el.tabIndex = 0;
  el.setAttribute('aria-label', metrics[metric][0] + '曲线，点击或按左右键选择时刻');
  const move = (e) => {
    const px = e.clientX - el.getBoundingClientRect().left;
    selected = rows.reduce(
      (best, r, i) => (Math.abs(xx(r.time) - px) < Math.abs(xx(rows[best].time) - px) ? i : best),
      0
    );
    display(selected);
  };
  el.onpointermove = move;
  el.onpointerleave = () => display((selected = pinned));
  el.onclick = (e) => {
    if (e.detail) move(e);
    pinned = selected;
    select(rows[pinned]);
  };
  el.onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      selected = Math.max(0, Math.min(rows.length - 1, selected + (e.key === 'ArrowRight' ? 1 : -1)));
      display(selected);
      pinned = selected;
      select(rows[pinned]);
    }
  };
}
