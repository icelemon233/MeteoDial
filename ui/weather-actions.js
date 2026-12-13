import {
  $,
  icon,
  escape,
  fmtNum,
  windDir,
  isoDay,
  clockTime,
  validText,
  HOUR,
  openDialog,
  closeButton,
} from './base.js';
import { stationTable, showWarnings, showCity } from './cma-weather.js';

export function placeLabel(place) {
  return place[7] === 2 && place[3] !== place[1] ? place[3] + ' · ' + place[1] : place[1];
}

export function supportsCity(place) {
  return !['香港', '澳门', '台湾'].includes(place[2]);
}

export function mapLink(time, from = 'home') {
  const q = new URLSearchParams({ time });
  if (from === 'weather') q.set('from', from);
  return '#/maps?' + q;
}

export function cityActions(place) {
  return supportsCity(place)
    ? `<button class="city-open btn">${icon('forecast', 16)}官方城市预报</button>
     <button class="warning-open btn">${icon('alert', 16)}预警记录</button>`
    : '';
}

export function weatherActions({ main, ctx, place, search, weather }) {
  const bind = (selector, fn) =>
    $(selector, main)?.addEventListener('click', fn, { signal: ctx.signal });
  bind('.hero-location', search);
  bind('.reload', () => void weather.refresh(true));
  bind('.city-open', () => showCity(place, weather.cityQuery, ctx, weather.match?.national?.km));
  bind('.warning-open', () => showWarnings(place, ctx));
  bind('.station-open', () => {
    const { station: s, report } = weather.snapshot();
    if (!s) return;
    const alternative = s.cma
      ? `<details class="secondary-report">
      <summary>中国气象局 WIS2 · ${validText(s.cma.time)}${s.cma.offline ? '（缓存站报）' : ''}</summary>
      ${stationTable(s.cma)}</details>`
      : '';
    const reference = weather.match ? '定位' : '区县代表点';
    const reason =
      s.kind === 'aviation' && report?.closest
        ? `<p class="muted">${escape(report.closest.name)}国家站 · ${escape(report.closest.id)} · ${report.nationalState === 'out-of-range' ? '距离超出 100 公里' : '暂无可用的附近站报'}</p>`
        : '';
    openDialog(`<div class="modal-head"><h2>${escape(stationLabel(s))}</h2>${closeButton()}</div>
      <p class="muted">${escape(s.id)} · ${escape(s.grade || (s.kind === 'aviation' ? s.station : s.source))} · 距${reference}约 ${fmtNum(s.km, 1)} km</p>
      ${stationTable(s)}<p class="muted">${escape(s.source)}${s.offline ? '（缓存）' : ''}</p>${alternative}${reason}`);
  });
}

export function stationLabel(s) {
  return s.kind === 'aviation'
    ? s.id + ' 航空站'
    : s.kind === 'city'
      ? s.station + '城市实况'
      : s.station + '国家站';
}

export function paintWeatherActions(main, state) {
  const reload = $('.reload', main);
  reload.disabled = state.updating;
  reload.title = state.updating ? '更新中' : '更新天气';
  reload.setAttribute('aria-busy', String(state.updating));
  const station = $('.station-open', main);
  const s = state.station;
  station.hidden = !s;
  if (s) {
    station.innerHTML = `${escape(stationLabel(s))} · ${fmtNum(s.km, 1)} km · ${clockTime(s.time)}${s.timeKind === 'updated' ? ' 更新' : ' 实测'}${s.offline ? ' · 缓存' : ''} ${icon('right', 14)}`;
  }
}

export function change(rows, now = Date.parse(rows[0]?.time)) {
  if (!rows.length) return null;
  const near = rows.filter((row) => Date.parse(row.time) < now + 24 * HOUR),
    first = near[0];
  if (!first) return null;
  const candidates = [],
    local = (t) => (isoDay(t) === isoDay(now) ? '' : '明天 ') + clockTime(t);
  for (let i = 0; i < near.length; i++) {
    const r = near[i],
      prev = near[i - 1];
    if (!Number.isFinite(r.rain) || r.rain < 0.2 || !r.interval) continue;
    const phaseChange =
      prev?.rain >= 0.2 && r.condition.includes('雪') && !prev.condition.includes('雪');
    if (i && prev?.rain >= 0.2 && !phaseChange) continue;
    const score =
      1.3 +
      Math.min(8, (r.rain / r.interval) * 1.6) +
      (r.condition.includes('雪') ? 1.2 : 0) +
      (phaseChange ? 1.2 : 0);
    const wetType = /雨|雪/.test(r.condition) ? r.condition : '降水';
    candidates.push({
      score,
      title:
        (i || Date.parse(r.time) > now ? local(r.time) + ' 前后' : '当前时段') +
        (phaseChange ? '预计转为' + wetType : '可能出现' + wetType),
      detail: '该时段预计降水 ' + fmtNum(r.rain, 1) + ' mm · ' + r.interval + ' 小时',
      at: r.time,
    });
  }
  let sharp = null;
  for (let i = 0; i < near.length; i++)
    for (let j = i + 1; j < near.length; j++) {
      if (Date.parse(near[j].time) - Date.parse(near[i].time) > 6 * HOUR) break;
      const diff = near[j].temp - near[i].temp;
      if (!sharp || Math.abs(diff) > Math.abs(sharp.diff)) sharp = { diff, a: near[i], b: near[j] };
    }
  if (sharp && Math.abs(sharp.diff) >= 3)
    candidates.push({
      score: Math.abs(sharp.diff) * 0.72,
      title:
        local(sharp.a.time) +
        ' 起气温' +
        (sharp.diff < 0 ? '下降' : '回升') +
        '约 ' +
        fmtNum(Math.abs(sharp.diff)) +
        '°',
      detail:
        local(sharp.a.time) +
        ' 至 ' +
        local(sharp.b.time) +
        '，预计由 ' +
        fmtNum(sharp.a.temp) +
        '° 变为 ' +
        fmtNum(sharp.b.temp) +
        '°',
      at: sharp.b.time,
    });
  const strongest = near.reduce((a, r) => ((r.wind ?? 0) > (a.wind ?? 0) ? r : a), first);
  if (Number.isFinite(first.wind) && strongest.wind - first.wind >= 3)
    candidates.push({
      score: (strongest.wind - first.wind) * 0.8,
      title: local(strongest.time) + ' 前后风力增强',
      detail: '预计' + windDir(strongest.direction) + ' ' + fmtNum(strongest.wind, 1) + ' m/s',
      at: strongest.time,
    });
  if (candidates.length)
    return candidates.sort((a, b) => b.score - a.score || Date.parse(a.at) - Date.parse(b.at))[0];
  const temps = near.map((r) => r.temp);
  return {
    title:
      (near.length >= 24 ? '未来一天气温约 ' : '可用时段气温约 ') +
      fmtNum(Math.min(...temps)) +
      '° 至 ' +
      fmtNum(Math.max(...temps)) +
      '°',
    detail: '预计' + first.condition + ' · ' + windDir(first.direction),
    at: first.time,
  };
}
