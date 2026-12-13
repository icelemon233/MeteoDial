import { $, $$, get, icon, escape, fmtNum, validText, safeLink } from './base.js';
import { drawMap, clampView } from './cartography.js';
import { frameStops, nearestFrame } from '../shared/timeline.mjs';
import { atFix, normalizeTrack, bestTrack } from './tracks.js';
export { bestTrack } from './tracks.js';

function coordinate(value, positive, negative) {
  return fmtNum(Math.abs(value), 1) + '°' + (value < 0 ? negative : positive);
}
const caption = (p) => coordinate(p.lon, 'E', 'W') + '　' + coordinate(p.lat, 'N', 'S');
const fullName = (entry, archived) =>
  [archived ? entry.id : entry.number, entry.name, !archived && (entry.active ? '跟踪中' : '已停编')]
    .filter(Boolean)
    .join(' · ');

export async function showTyphoons({ main, ctx, views }) {
  main.classList.add('storm-page');
  main.innerHTML = `<section class="storm-stage">
    <div class="storm-filters">
      <div class="seg storm-tabs" role="group" aria-label="路径资料">
        <button>当前与近期</button><button>历史最佳路径</button>
      </div>
      <label class="storm-year">年份<select aria-label="台风年份"></select></label>
      <label class="storm-choice">台风<select aria-label="选择台风"></select></label>
      <button class="btn storm-update">${icon('refresh', 16)}更新</button>
    </div>
    <div class="storm-meta"><span class="storm-status" role="status"></span><span class="storm-source"></span></div>
    <div class="storm-space">
      <section class="panel storm-map" hidden>
        <canvas role="img" aria-label="台风定位和路径"></canvas>
        <div class="storm-fix" aria-live="polite"></div>
      </section>
      <div class="storm-empty panel" role="status"></div>
    </div>
    <div class="storm-time timeline panel" hidden>
      <button id="play" aria-label="播放台风路径" aria-pressed="false">${icon('play', 17)}</button>
      <button class="iconbtn storm-prev" aria-label="上一定位">${icon('left', 16)}</button>
      <div class="storm-range">
        <input type="range" min="0" max="1" value="0" aria-label="定位时间轴">
        <div class="storm-endpoints"></div>
      </div>
      <button class="iconbtn storm-next" aria-label="下一定位">${icon('right', 16)}</button>
      <label>北京时<select aria-label="台风定位时刻"></select></label>
    </div>
  </section><div class="storm-details"></div>`;
  const state = views.storms;
  state.archive ||= {};
  state.recent ||= {};
  let historical = state.mode === 'archive';
  const current = () => (historical ? state.archive : state.recent);
  const tabs = $$('.storm-tabs button', main);
  const year = $('.storm-year select', main),
    choice = $('.storm-choice select', main);
  const time = $('.storm-time select', main),
    range = $('.storm-range input', main);
  const retry = $('.storm-update', main),
    status = $('.storm-status', main);
  const map = $('.storm-map', main),
    empty = $('.storm-empty', main);
  const canvas = $('canvas', map),
    fix = $('.storm-fix', map);
  const details = $('.storm-details', main),
    source = $('.storm-source', main);
  const player = $('.storm-time', main),
    play = $('#play', player);
  const prev = $('.storm-prev', player),
    next = $('.storm-next', player);
  let revision = 0,
    track,
    rows = [],
    trackIndex = 0,
    stops = [],
    timer = 0,
    load;
  function cancelPending() {
    revision++;
    load?.abort();
    load = new AbortController();
    return revision;
  }
  function stop() {
    clearTimeout(timer);
    timer = 0;
    play.setAttribute('aria-pressed', 'false');
    play.setAttribute('aria-label', '播放台风路径');
    play.innerHTML = icon('play', 17);
  }
  function reset(message) {
    stop();
    track = null;
    details.replaceChildren();
    source.replaceChildren();
    time.replaceChildren();
    map.hidden = player.hidden = true;
    empty.hidden = false;
    empty.innerHTML = `<h2>${escape(message)}</h2>`;
  }
  function unavailable(message, failure = false) {
    reset(message);
    if (failure) {
      const b = document.createElement('button');
      b.className = 'btn retry';
      b.textContent = '重试';
      b.onclick = populate;
      empty.append(b);
    }
    if (!historical) {
      const action = document.createElement('button');
      action.className = 'btn archive-link';
      action.textContent = '浏览历史最佳路径';
      action.onclick = () => tabs[1].click();
      empty.append(action);
    }
  }
  function paint() {
    if (!track || !ctx.active) return;
    const { p, forecasts, bounds } = atFix(track, trackIndex);
    const drawn = track;
    void drawMap(
      canvas,
      { storms: [{ ...track, forecasts }], valid: p.time },
      { bbox: clampView(bounds), cities: canvas.clientWidth >= 420 }
    ).catch(() => {
      if (ctx.active && track === drawn) unavailable('路径底图未加载', true);
    });
  }
  function move(index) {
    if (!track) return;
    trackIndex = Math.min(track.analyses.length - 1, Math.max(0, index));
    const { p, forecasts } = atFix(track, trackIndex);
    // A live view following the newest fix continues to follow on refresh.
    current().time = trackIndex === track.analyses.length - 1 ? null : p.time;
    time.value = String(trackIndex);
    range.value = String(stops[trackIndex]);
    range.setAttribute('aria-valuetext', validText(p.time));
    prev.disabled = trackIndex === 0;
    next.disabled = trackIndex === track.analyses.length - 1;
    fix.innerHTML = `<b>${escape(track.name)}</b><span>${caption(p)}</span>
      ${Number.isFinite(p.pressure) ? '<span>' + fmtNum(p.pressure) + ' hPa</span>' : ''}
      ${Number.isFinite(p.wind) ? '<span>' + fmtNum(p.wind, 1) + ' m/s</span>' : ''}
      <span>${trackIndex + 1} / ${track.analyses.length}</span>`;
    source.innerHTML = `${track.offline ? '缓存 · ' : ''}${safeLink(track.url, track.source)}
      ${historical ? ' · 事后最佳路径' : forecasts.length ? ' · 实线定位，虚线预报' : ' · 机构定位'}`;
    details.innerHTML = forecasts.length
      ? `<section class="panel">
      <h2>预报路径</h2>
      <table><thead><tr><th>有效时刻（北京时）</th><th>中心位置</th><th>气压</th><th>风速</th></tr></thead>
      <tbody>${forecasts
        .map(
          (row) => `<tr><td>${validText(row.time)}</td><td>${caption(row)}</td>
        <td>${Number.isFinite(row.pressure) ? fmtNum(row.pressure) + ' hPa' : '—'}</td>
        <td>${Number.isFinite(row.wind) ? fmtNum(row.wind, 1) + ' m/s' : '—'}</td></tr>`
        )
        .join('')}</tbody></table>
    </section>`
      : '';
    paint();
  }
  const seek = (index) => {
    stop();
    move(index);
  };
  function playPath() {
    if (!track || track.analyses.length < 2) return;
    if (timer) {
      stop();
      return;
    }
    if (trackIndex === track.analyses.length - 1) move(0);
    play.setAttribute('aria-pressed', 'true');
    play.setAttribute('aria-label', '暂停台风路径');
    play.innerHTML = icon('pause', 17);
    function tick() {
      if (!ctx.active || !track || document.hidden) return stop();
      move(trackIndex + 1);
      if (trackIndex >= track.analyses.length - 1) return stop();
      timer = setTimeout(tick, 520);
    }
    timer = setTimeout(tick, 520);
  }
  async function select() {
    if (!choice.value) return;
    const seq = cancelPending();
    reset('正在读取路径…');
    const selected = choice.value;
    if (current().id !== selected) current().time = null;
    current().id = selected;
    try {
      const s = historical
        ? bestTrack(rows.find((s) => s.id === selected))
        : await get('/api/typhoon?id=' + encodeURIComponent(selected), load.signal);
      if (!ctx.active || seq !== revision) return;
      track = normalizeTrack(s, selected);
      const points = track.analyses;
      const dates = points.map((p) => Date.parse(p.time));
      stops = frameStops(dates);
      time.replaceChildren(...points.map((p, i) => new Option(validText(p.time), String(i))));
      range.max = String(stops.at(-1) || 1);
      play.disabled = range.disabled = time.disabled = points.length < 2;
      $('.storm-endpoints', main).innerHTML =
        `<time>${validText(points[0].time)}</time><time>${validText(points.at(-1).time)}</time>`;
      map.hidden = player.hidden = false;
      empty.hidden = true;
      const stamp = Date.parse(current().time);
      move(Number.isFinite(stamp) ? nearestFrame(dates, stamp) : points.length - 1);
    } catch (e) {
      if (ctx.active && seq === revision) unavailable('路径读取失败，' + e.message, true);
    }
  }
  async function populate() {
    const seq = cancelPending();
    reset('正在读取路径目录…');
    tabs.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(Boolean(i) === historical));
      button.classList.toggle('on', Boolean(i) === historical);
    });
    year.parentElement.hidden = !historical;
    choice.parentElement.hidden = true;
    choice.replaceChildren();
    retry.hidden = historical;
    retry.disabled = true;
    status.textContent = '';
    try {
      if (historical) {
        if (!year.length) {
          const meta = await get('/assets/data/typhoons/index.json', load.signal);
          if (!ctx.active || seq !== revision) return;
          year.replaceChildren(...meta.years.map((y) => new Option(y + ' 年', String(y))));
          if (current().year) year.value = current().year;
        }
        current().year = year.value;
        const entries = await get('/assets/data/typhoons/' + year.value + '.json.gz', load.signal);
        if (!ctx.active || seq !== revision) return;
        rows = entries;
        status.textContent = year.value + ' 年 · ' + rows.length + ' 条已归档路径';
      } else {
        const list = await get('/api/typhoons', load.signal);
        if (!ctx.active || seq !== revision) return;
        rows = list.items;
        const active = rows.filter((r) => r.active).length;
        const stale =
          list.delayed || list.offline || Date.now() - Date.parse(list.checked) > 30 * 60_000;
        status.textContent = `${list.source} · ${validText(list.checked)} 北京时 · ${stale ? '最近更新的记录' : active ? active + ' 个气旋正在跟踪' : '当前无活动气旋'}`;
      }
      retry.disabled = false;
      if (!rows.length) {
        unavailable(historical ? '该年暂无归档' : '监测目录暂无路径');
        return;
      }
      choice.parentElement.hidden = false;
      choice.replaceChildren(...rows.map((row) => new Option(fullName(row, historical), row.id)));
      choice.value =
        rows.find((row) => row.id === current().id)?.id ||
        rows.find((row) => row.active)?.id ||
        rows[0].id;
      await select();
    } catch (e) {
      if (!ctx.active || seq !== revision) return;
      retry.disabled = false;
      unavailable(historical ? '暂时无法读取本地归档' : '当前监测源不可用', true);
    }
  }
  tabs.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (historical === Boolean(i)) return;
        historical = Boolean(i);
        state.mode = historical ? 'archive' : 'recent';
        void populate();
      })
  );
  year.onchange = () => {
    current().id = null;
    current().time = null;
    void populate();
  };
  choice.onchange = select;
  retry.onclick = populate;
  time.onchange = () => seek(Number(time.value));
  range.oninput = () => seek(nearestFrame(stops, Number(range.value)));
  range.onkeydown = (e) => {
    const offset = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (!offset) return;
    e.preventDefault();
    seek(trackIndex + offset);
  };
  prev.onclick = () => seek(trackIndex - 1);
  next.onclick = () => seek(trackIndex + 1);
  play.onclick = playPath;
  const resize = new ResizeObserver(paint);
  resize.observe(canvas);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop();
    },
    { signal: ctx.signal }
  );
  ctx.onClose(() => {
    revision++;
    load?.abort();
    stop();
    resize.disconnect();
  });
  await populate();
}
