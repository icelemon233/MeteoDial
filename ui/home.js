import {
  $,
  $$,
  get,
  icon,
  wxIcon,
  fmtNum,
  escape,
  validText,
  dateText,
  isoDay,
  clockTime,
  HOUR,
} from './base.js';
import {
  placeLabel,
  weatherActions,
  paintWeatherActions,
  change,
  mapLink,
  cityActions,
} from './weather-actions.js';
import { isNight, hourAt } from '../shared/outlook.mjs';
import { loadArchive } from './archive-index.js';
import { forecastRun } from './levels.js';
import { bindDial, dialFace } from './dial.js';

function hubLink(key, name, glyph, tone) {
  return `<a class="cn-link" data-nav="${key}" data-tone="${tone}" href="#/${key}">
    <span class="cn-link-label"><span class="cn-symbol">${icon(glyph)}</span>${name}
      ${icon('right', 16).replace('class="icon"', 'class="cn-go icon"')}</span>
    <span class="cn-link-content"><span class="cn-reading"><small>读取中…</small></span></span>
  </a>`;
}

function linkDetails({ ctx, main, views }) {
  function set(key, value, unit, art = '') {
    if (!ctx.active) return;
    $(`[data-nav="${key}"] .cn-link-content`, main).innerHTML =
      `<span class="cn-reading">${escape(value)}<small>${escape(unit)}</small></span>${art}`;
  }
  const curve = `<svg viewBox="0 0 100 46" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
    <path d="M1 37C48 45 33 3 66 7S84 32 99 31M1 27C41 36 32-4 68 1M25 45C46 42 48 13 65 14S78 41 99 40"/>
    <ellipse cx="64" cy="30" rx="13" ry="9" transform="rotate(56,64,30)"/><ellipse cx="64" cy="30" rx="5" ry="3" transform="rotate(56,64,30)"/></svg>`;
  const cyclone = `<svg viewBox="0 0 100 46" aria-hidden="true" fill="none" stroke="currentColor">
    <path d="M6 37Q51 39 58 9Q61 0 81 4" stroke-dasharray="3 4" stroke-width="2"/>
    <circle cx="10" cy="37" r="3" fill="currentColor"/><circle cx="30" cy="34" r="3"/>
    <g transform="translate(28 1) scale(1.75)" stroke-width="1.7" stroke-linecap="round"> <path d="M19 4C11 1 5 8 8 14Q11 19 16 15M5 20C13 23 19 16 16 10Q13 5 8 9"/><circle cx="12" cy="12" r="1.2"/></g></svg>`;
  const update = () => {
    if (document.hidden || !ctx.active) return;
    forecastRun()
      .then(({ run }) => {
        const at = Date.parse(run);
        if (!Number.isFinite(at)) throw Error();
        set('maps', clockTime(at), dateText(at, { month: 'numeric', day: 'numeric' }) + ' 起报', curve);
      })
      .catch(() => set('maps', '', '预报与观测', curve));
    get('/api/typhoons', ctx.signal)
      .then((list) => {
        const current = list.items.filter((s) => s.active);
        const delayed =
          list.delayed ||
          list.offline ||
          !Number.isFinite(Date.parse(list.checked)) ||
          Date.now() - Date.parse(list.checked) > HOUR / 2;
        if (delayed) set('typhoons', '', '最近资料 · ' + validText(list.checked), cyclone);
        else set('typhoons', current.length, '个活动气旋', cyclone);
      })
      .catch(() => set('typhoons', '', '监测暂缺', cyclone));
  };
  loadArchive()
    .then(({ events }) => {
      const counts = [...new Set(events.map((e) => e.year))]
        .sort()
        .slice(-9)
        .map((y) => events.filter((e) => e.year === y).length);
      const bars = counts
        .map((n, i) => {
          const h = Math.round((40 * n) / Math.max(...counts));
          return `<rect x="${i * 11}" y="${44 - h}" rx="3" width="6.5" height="${h}" opacity="${0.35 + i * 0.075}"/>`;
        })
        .join('');
      set(
        'cases',
        events.length,
        '起事件',
        `<svg viewBox="0 0 96 46" fill="currentColor" aria-hidden="true">${bars}</svg>`
      );
    })
    .catch(() => set('cases', '', '查看归档'));
  if (views.filter) $('[data-nav="cases"]', main).href = '#/cases' + views.filter;
  update();
  let last = Date.now();
  const tick = () => {
    if (Date.now() - last < 10 * 60_000 || document.hidden) return;
    last = Date.now();
    update();
  };
  const interval = setInterval(tick, 10 * 60_000);
  document.addEventListener('visibilitychange', tick, { signal: ctx.signal });
  ctx.onClose(() => clearInterval(interval));
}

export function showHome(env) {
  const { main, ctx, place, weather, views } = env;
  main.innerHTML = `<section class="cn-hub" aria-label="天气首页">
    <div class="cn-focus">
      <div class="cn-summary">
        <div class="today-place">
          <h1><button class="hero-location" title="选择地点（Ctrl+K）">${icon('pin', 21)}<span>${escape(placeLabel(place))}</span>${icon('down', 15)}</button></h1>
          <button type="button" class="iconbtn reload" aria-label="更新天气">${icon('refresh', 17)}</button>
          <time class="today-date"></time>
        </div>
        <div class="cn-value" aria-live="polite"><span id="now-temp">—°</span><div class="condition"></div></div>
        <div class="source-line">
          <button class="station-open" hidden></button><span id="grid-status" role="status"></span>
          <button class="textlink return-now" hidden>回到现在</button>
        </div>
        <a class="change-summary" href="#/maps"><span></span>${icon('right', 15)}</a>
        <div class="hour-band" role="group" aria-label="逐时预报">
          <div id="home-hours"></div>
          <a class="hour-all" href="#/weather" aria-label="完整预报">${icon('right', 16)}</a>
        </div>
        <div class="hub-actions">
          <a class="btn to-forecast" href="#/weather">${icon('calendar', 16)}详细预报</a>
          ${cityActions(place)}
        </div>
      </div>
      <div class="cn-illustration">
        <div class="dial-wrap"><div id="dial" role="slider" aria-label="逐小时预报时刻" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" tabindex="0"></div>
        <a class="dial-label" href="#/maps" title="在天气图查看此时次"></a></div>
      </div>
    </div>
    <nav class="cn-links" aria-label="常用功能">
      ${hubLink('maps', '天气图', 'layers', 'accent')}
      ${hubLink('typhoons', '台风监测', 'cyclone', 'violet')}
      ${hubLink('cases', '重大灾害分析', 'book', 'warm')}
    </nav>
  </section>`;
  weatherActions(env);
  linkDetails(env);
  const dial = $('#dial'),
    band = $('#home-hours'),
    label = $('.dial-label');
  const selected = views.home;
  let hours = [],
    dialKey = '',
    painted = '';
  function choose(time) {
    const value = time && Date.parse(time) !== hourAt(Date.now()) ? time : null;
    if (value === selected.time) return;
    selected.time = value;
    views.forecast.time = value;
    draw(weather.snapshot());
  }
  bindDial(dial, () => hours, choose);
  band.onclick = (e) => {
    const cell = e.target.closest('[data-time]');
    if (cell) choose(cell.dataset.time);
  };
  $('.return-now').onclick = () => choose(null);
  function draw(next) {
    if (!ctx.active) return;
    const { data, station, stationPending, forecastPending } = next;
    const now = Date.now(),
      start = hourAt(now);
    hours = (data?.hourly || []).filter((r) => Date.parse(r.time) < start + 24 * HOUR);
    const preview = hours.find((r) => r.time === selected.time && Date.parse(r.time) > start);
    if (!preview) selected.time = null;
    const row = preview || data?.current;
    const time = row?.time || start;
    const live = !preview && station;
    const temp = live ? station.temp : row?.temp;
    const condition = row && row.condition !== '暂无' ? row.condition : '';
    const currentDay = isoDay(now) === isoDay(time);
    paintWeatherActions(main, next);
    $('.today-date').textContent = dateText(time, { month: 'long', day: 'numeric', weekday: 'short' });
    $('#now-temp').textContent = fmtNum(temp) + '°';
    $('.condition').innerHTML =
      `<b>${live ? (station.kind === 'city' ? '城市实况' : '实测气温') : preview ? (currentDay ? '' : '明天 ') + clockTime(time) : row ? '格点预报' : forecastPending ? '更新中' : '暂无气温'}</b>
       <span>${condition ? (live ? clockTime(time) + ' 预报 · ' : '') + escape(condition) : ''}</span>`;
    $('.return-now').hidden = !preview;
    $('.station-open').hidden = !live;
    $('#grid-status').textContent = live
      ? ''
      : row
        ? `${validText(time)} · MET Norway${data.offline ? ' · 缓存' : ''}${!preview && stationPending ? ' · 正在查站报' : ''}`
        : forecastPending
          ? '正在读取气象资料…'
          : data
            ? '当前时次暂无预报'
            : '暂时无法读取天气';
    const changeInfo = change(hours, now);
    const jump = $('.change-summary');
    const linkTime = preview ? row.time : changeInfo?.at;
    jump.href = linkTime ? mapLink(linkTime) : '#/maps';
    const summary = preview
      ? `${condition || '预报'} · ${Number.isFinite(row.rain) ? '降水 ' + fmtNum(row.rain, 1) + ' mm / ' + row.interval + ' h' : '降水缺测'} · 风速 ${fmtNum(row.wind, 1)} m/s`
      : changeInfo
        ? changeInfo.title
        : forecastPending
          ? '正在读取预报…'
          : '预报暂缺，查看天气图';
    $('span', jump).textContent = (live && data?.offline ? '缓存预报 · ' : '') + summary;
    jump.title = (changeInfo && !preview ? changeInfo.detail + ' · ' : '') + '查看天气图';
    const active = hours.findIndex((r) => r.time === row?.time);
    const startIndex = Math.max(0, active - (active % 6));
    const shown = hours.slice(startIndex, startIndex + 6);
    const key = JSON.stringify([startIndex, shown, start, !!forecastPending && !shown.length]);
    if (painted !== key) {
      painted = key;
      const refocus = band.contains(document.activeElement);
      band.innerHTML = shown.length
        ? shown
            .map(
              (
                r
              ) => `<button data-time="${escape(r.time)}" aria-label="${validText(r.time)} ${escape(r.condition)} ${fmtNum(r.temp)} 度">
        <span>${clockTime(r.time)}</span>
        ${wxIcon(r.condition, isNight(r))}<b>${fmtNum(r.temp)}°</b></button>`
            )
            .join('')
        : `<span class="hour-empty">${forecastPending ? '正在读取逐时预报…' : '没有可用的逐时预报'}</span>`;
      if (refocus) band.querySelector('button')?.focus({ preventScroll: true });
    }
    for (const b of $$('button', band))
      b.setAttribute('aria-pressed', String(b.dataset.time === row?.time));
    const artKey = [time, row?.code, condition].join();
    if (artKey !== dialKey) {
      dialKey = artKey;
      dial.innerHTML = dialFace(row, time);
    }
    dial.tabIndex = hours.length ? 0 : -1;
    dial.setAttribute('aria-disabled', String(!hours.length));
    dial.setAttribute('aria-valuemax', String(Math.max(hours.length - 1, 0)));
    dial.setAttribute('aria-valuenow', String(Math.max(active, 0)));
    dial.setAttribute('aria-valuetext', validText(time) + ' ' + (condition || '暂无预报'));
    label.href = row ? mapLink(row.time) : '#/maps';
    label.innerHTML = `${icon('time', 15)} ${currentDay ? '' : '明天 '}${clockTime(time)} · ${row ? '查看天气图' : forecastPending ? '更新中' : '天气图'} ${icon('right', 14)}`;
  }
  return weather.watch(ctx, draw);
}
