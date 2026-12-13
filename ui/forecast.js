import {
  $,
  $$,
  icon,
  wxIcon,
  escape,
  fmtNum,
  windDir,
  isoDay,
  md,
  dateText,
  clockTime,
  validText,
  HOUR,
  failBox,
  openDialog,
  closeButton,
} from './base.js';
import { closestChapter, loadArchive } from './archive-index.js';
import { chart, metrics } from './forecast-chart.js';
import {
  placeLabel,
  cityActions,
  weatherActions,
  paintWeatherActions,
  mapLink,
} from './weather-actions.js';
import { isNight } from '../shared/outlook.mjs';

function stats(p) {
  return [
    [
      'wind',
      '风速',
      fmtNum(p?.wind, 1),
      'm/s',
      p?.wind === 0 ? '静风' : Number.isFinite(p?.wind) ? windDir(p.direction) : '',
    ],
    ['drop', '相对湿度', fmtNum(p?.rh), '%', null],
    ['gauge', '海平面气压', fmtNum(p?.pressure), 'hPa', null],
  ]
    .map(
      ([ico, n, v, u, more]) =>
        `<div class="stat"><span>${icon(ico, 17)}${n}</span><b>${v}<small>${u}</small></b>${more ? `<em>${more}</em>` : ''}</div>`
    )
    .join('');
}

function dailyForecast(days) {
  const min = Math.min(...days.map((d) => d.low)),
    max = Math.max(...days.map((d) => d.high));
  const position = (value) => (max === min ? 50 : ((value - min) / (max - min)) * 100);
  return days
    .map((d, i) => {
      const date = d.date + 'T04:00Z';
      const name = d.date === isoDay(Date.now()) ? '今天' : dateText(date, { weekday: 'short' });
      const extent = d.partial ? '可用时段' : '全天';
      const description = `${md(date)} ${d.condition}，${extent} ${fmtNum(d.low)} 至 ${fmtNum(d.high)} 度`;
      return `<button class="day-row" data-day="${i}" aria-label="${escape(description)}" title="${escape(description)}">
      <span><b>${name}</b><small>${d.date.slice(5).replace('-', '/')}</small></span>
      <i>${wxIcon(d.condition, isNight(d))}</i><span class="daily-low">${fmtNum(d.low)}°</span>
      <span class="range-bar"><i style="left:${position(d.low)}%;right:${100 - position(d.high)}%"></i></span>
      <b>${fmtNum(d.high)}°</b>${icon('right', 14)}</button>`;
    })
    .join('');
}

function showDay(day, place, ctx, view, returnTo) {
  const rows = day.rows
    .map(
      (
        r
      ) => `<a class="forecast-time" data-time="${escape(r.time)}" href="${escape(mapLink(r.time, 'weather'))}"
    aria-label="${validText(r.time)} ${escape(r.condition)}，${fmtNum(r.temp)} 度，查看天气图">
      <time>${clockTime(r.time)}</time>${wxIcon(r.condition, isNight(r))}
      <span>${escape(r.condition)}</span><b>${fmtNum(r.temp)}°</b>
      <span>${Number.isFinite(r.rain) && r.interval ? fmtNum(r.rain, 1) + ' mm / ' + r.interval + ' h' : '降水缺测'}</span>
      ${icon('layers', 16)}</a>`
    )
    .join('');
  const total = Number.isFinite(day.rain)
    ? `${day.rainHours} 小时有资料，累计降水 ${fmtNum(day.rain, 1)} mm`
    : '降水缺测';
  const duration = day.partial ? '可用时段' : '全天';
  openDialog(
    `<div class="modal-head"><h2>${md(day.date + 'T04:00Z')} · ${escape(placeLabel(place))}</h2>${closeButton()}</div>
    <div class="day-summary">${wxIcon(day.condition, isNight(day))}<b>${fmtNum(day.low)}° — ${fmtNum(day.high)}°</b><span>${escape(day.condition)}</span></div>
    <p class="muted">${duration} · ${total} · 最大风速 ${fmtNum(day.wind, 1)} m/s</p>
    <div class="detail-times">${rows}</div>`,
    (dialog) => {
      $('.detail-times', dialog).onclick = (event) => {
        const link = event.target.closest('a');
        if (!ctx.active || !link) return;
        view.returnDay = { date: day.date, time: link.dataset.time };
        dialog.close();
      };
      if (returnTo) {
        const target = $$('.forecast-time', dialog).find((a) => a.dataset.time === returnTo);
        target?.setAttribute('aria-current', 'time');
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'nearest' });
      }
    }
  );
}

export function showForecast(env) {
  const { main, weather, ctx, place, views, catalog } = env;
  const view = views.forecast;
  view.metric ||= 'temp';
  const back = views.previous === 'maps' ? view.returnDay : null;
  delete view.returnDay;
  if (back) view.time = back.time;
  main.innerHTML = `<div class="page-head forecast-head">
    <h2><button class="hero-location">${icon('pin')}<span>${escape(placeLabel(place))}</span> ${icon('down', 15)}</button></h2>
    <div class="weather-actions">${cityActions(place)}
      <button class="btn reload" aria-label="更新天气">${icon('refresh', 15)}更新</button></div></div>
    <div class="forecast-observation"><strong></strong><button class="station-open" hidden></button><span role="status"></span></div>
    <div id="weather-details" class="loading">正在读取逐小时与逐日预报…</div>`;
  weatherActions(env);
  const container = $('#weather-details', main);
  let rendered,
    observer,
    currentDayDate,
    resumeDay = back;
  const stop = () => observer?.disconnect();
  ctx.onClose(stop);
  function renderChapter() {
    const box = $('.case-pick', container);
    void loadArchive()
      .then(({ events }) => {
        if (!ctx.active || !box.isConnected) return;
        const pick = closestChapter(events, catalog, place);
        if (!pick) return;
        const { chapter, event } = pick;
        box.href =
          '#/cases/' +
          encodeURIComponent(event) +
          '?section=' +
          encodeURIComponent(chapter.id) +
          '&from=weather';
        box.innerHTML = `<img src="/assets/cases/${escape(chapter.id)}/cover.jpg" alt="" width="120" height="70">
        <span><b>${escape(chapter.title)}</b><small>历史专题 · ${escape(chapter.run.slice(0, 7).replace('-', ' 年 '))} 月</small></span>${icon('right', 16)}`;
        box.hidden = false;
      })
      .catch(() => {
        /* The forecast remains available independently of the archive. */
      });
  }
  function render(data) {
    stop();
    const { hourly, daily, current } = data;
    const full =
      hourly.length === 48 && hourly.every((r, i) => Date.parse(r.time) === data.hour + i * HOUR);
    const hours = full
      ? '未来 48 小时'
      : hourly.length
        ? `${validText(hourly[0].time)} — ${validText(hourly.at(-1).time)}`
        : '暂缺';
    container.className = '';
    container.innerHTML = `<div class="stats-band"></div>
      ${data.offline ? '<div class="notice" role="status">连接暂不可用，仅显示缓存中尚未过期的预报。</div>' : ''}
      <div class="home-grid">
        <div class="home-left">
          <section class="panel hour-panel">
            <div class="section-top"><h2>${icon('time')}逐时预报</h2>
              <div id="metrics" class="seg" aria-label="预报要素" role="group">${Object.entries(metrics)
                .map(
                  ([key, [label]]) =>
                    `<button data-metric="${key}" aria-pressed="${view.metric === key}">${label}</button>`
                )
                .join('')}</div>
            </div>
            <div class="chart-meta"><span>${hours}</span><span id="chart-unit"></span></div>
            <div id="hour-chart" class="chart"></div>
            <div id="picked-row"></div>
          </section>
          <a class="panel case-pick" hidden></a>
        </div>
        <section class="panel day-panel">
          <div class="section-top"><h2>${icon('calendar')}${daily.length === 10 ? '十日天气' : '逐日天气'}</h2>
            <span class="muted">低温 / 高温</span></div>
          <div class="day-list">${dailyForecast(daily)}</div>
        </section>
      </div>`;
    renderChapter();
    const graph = $('#hour-chart', main);
    const reflectSelection = (r) => {
      const box = $('#picked-row', main);
      const reading = r || current;
      $('.stats-band', container).innerHTML = `${stats(reading)}
        <div class="source-meta"><span>${reading ? validText(reading.time) + ' 格点预报' : '当前预报缺测'}</span>
          <b>MET Norway · ${validText(data.issued)} 发布${data.offline ? ' · 缓存' : ''}</b></div>`;
      if (!r) {
        box.replaceChildren();
        return;
      }
      view.time = r.time;
      box.innerHTML = `<span>${wxIcon(r.condition, isNight(r))} ${escape(r.condition)} · ${fmtNum(r.temp)}°</span>
        <a class="textlink" href="${escape(mapLink(r.time, 'weather'))}">${validText(r.time)} 天气图 ${icon('layers', 15)}</a>`;
    };
    const update = () => {
      if (!graph.isConnected || !ctx.active) return;
      $('#chart-unit', main).textContent = metrics[view.metric][1];
      chart(graph, hourly, view.metric, view.time, reflectSelection);
    };
    $('#metrics').onclick = (e) => {
      const b = e.target.closest('[data-metric]');
      if (!b) return;
      view.metric = b.dataset.metric;
      for (const button of $$('#metrics button'))
        button.setAttribute('aria-pressed', String(button === b));
      update();
    };
    $('.day-list').onclick = (e) => {
      const button = e.target.closest('[data-day]');
      if (!button) return;
      const day = daily[Number(button.dataset.day)];
      currentDayDate = day.date;
      showDay(day, place, ctx, view);
    };
    observer = new ResizeObserver(update);
    observer.observe(graph);
    update();
    if (resumeDay && !$('#dialog').open) {
      const day = daily.find((d) => d.date === resumeDay.date);
      if (day) {
        currentDayDate = day.date;
        showDay(day, place, ctx, view, resumeDay.time);
      }
      resumeDay = null;
    } else if (currentDayDate && $('#dialog').open && $('.detail-times')) {
      const day = daily.find((d) => d.date === currentDayDate);
      if (day) showDay(day, place, ctx, view, document.activeElement?.dataset.time);
      else $('#dialog').close();
    }
  }
  return weather.watch(ctx, (state) => {
    const { data, station, error, forecastPending, stationPending } = state;
    paintWeatherActions(main, state);
    $('.forecast-observation strong', main).textContent = station
      ? fmtNum(station.temp, 1) + ' °C'
      : '';
    $('.forecast-observation span', main).textContent = station
      ? ''
      : stationPending
        ? '正在读取附近站报…'
        : '附近暂无可用实况';
    if (data && data !== rendered) render(data);
    else if (!data && !forecastPending) {
      stop();
      container.className = 'panel';
      container.innerHTML =
        failBox(error || '当前没有可用预报') +
        '<a class="offline-case" href="#/cases">浏览离线灾害回放 ' +
        icon('arrow', 15) +
        '</a>';
      $('.retry', container).onclick = () => void weather.refresh(true);
    }
    rendered = data;
  });
}
