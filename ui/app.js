import { prefs, save, showSettings, migrateLocation } from './shell.js';
import { get, $, icon, escape, context, failBox } from './base.js';
import { showHome } from './home.js';
import { showForecast } from './forecast.js';
import { showMaps, prepareLiveMap } from './viewer.js';
import { showTyphoons } from './typhoons.js';
import { showDisasters } from './disasters.js';
import { weatherSession } from './weather-session.js';
import { searchDialog } from './places.js';

const main = $('#content');
const labels = {
  home: '首页',
  weather: '本地预报',
  maps: '天气图',
  typhoons: '台风监测',
  cases: '重大灾害分析',
  settings: '设置',
};

async function start() {
  const [places, catalog] = await Promise.all([
    get('/assets/data/places.json'),
    get('/assets/data/catalog.json'),
  ]);
  const byId = new Map(places.map((p) => [p[0], p]));
  await migrateLocation(byId);
  let place = byId.get(prefs.place) || byId.get('371002');
  let weather = weatherSession(place, null),
    ctx,
    warmTimer;
  let recent = prefs.recent.filter((id) => byId.has(id)).slice(0, 5);
  const views = { cases: new Map(), storms: {}, filter: '', maps: {}, forecast: {}, home: {} };
  const search = () => searchDialog({ places, byId, recent, place, selectPlace });

  function selectPlace(id, match = null) {
    if (!byId.has(id)) return;
    const key = main.dataset.page;
    ctx?.close();
    ctx = null;
    weather.dispose();
    place = byId.get(id);
    weather = weatherSession(place, match);
    views.maps = key === 'maps' ? { ...views.maps, cursor: null, bbox: null } : {};
    views.home = {};
    views.forecast = {};
    recent = [...new Set([id, ...recent])].slice(0, 5);
    void save({ place: id, recent }).catch(() => {});
    // Changing the city inside a map must update the reference point in that map.
    const target = key === 'maps' ? '#/maps' : key === 'weather' ? '#/weather' : '#/home';
    if (location.hash === target) void route();
    else location.hash = target;
  }

  async function route() {
    clearTimeout(warmTimer);
    ctx?.close();
    if ($('#dialog').open) $('#dialog').close();
    ctx = context();
    const own = ctx;
    const [fragment, raw] = location.hash.slice(1).split('?');
    const path = fragment.split('/').filter(Boolean);
    const key = Object.hasOwn(labels, path[0]) ? path[0] : 'home';
    const params = new URLSearchParams(raw);
    const eventId = path[1] === 'disasters' ? path[2] : path[1];
    const current = location.hash || '#/home';
    const back =
      key === 'cases' && eventId
        ? '#/cases'
        : key === 'settings' && views.back
          ? views.back
          : key === 'maps' && params.get('from') === 'weather'
            ? '#/weather'
            : '#/home';
    const backLabel = labels[back.split(/[/?]/)[1]] || '首页';
    $('#breadcrumb').innerHTML =
      key === 'home'
        ? ''
        : `<a class="cn-back" href="${escape(back)}" aria-label="返回${backLabel}" title="返回${backLabel}">${icon('left')}</a><h1>${labels[key]}</h1>`;
    $('#settings-nav').hidden = key === 'settings';
    $('#settings-nav').onclick = () => {
      views.back = location.hash || current;
    };
    $('#search').hidden = !['maps', 'weather'].includes(key);
    document.title = 'MeteoDial · ' + (key === 'home' ? '观象' : labels[key]);
    views.previous = main.dataset.page;
    views.returning = main.dataset.page === 'settings' && views.back === current;
    main.dataset.page = key;
    main.className = '';
    main.scrollTop = 0;
    main.replaceChildren();
    const env = {
      main,
      ctx,
      place,
      locationMatch: weather.match,
      catalog,
      byId,
      params,
      search,
      weather,
      views,
    };
    try {
      switch (key) {
        case 'home':
          return await showHome(env);
        case 'weather':
          return await showForecast(env);
        case 'maps':
          return await showMaps(env, null);
        case 'typhoons':
          return await showTyphoons(env);
        case 'cases':
          return await showDisasters(env, eventId);
        case 'settings':
          return showSettings(env);
      }
    } catch (error) {
      if (!own.active) return;
      main.innerHTML = failBox(error.message, '重新载入');
      $('.retry', main).onclick = route;
    }
  }

  function warm(event) {
    const a = event.target.closest?.('a[href^="#/maps"]');
    if (!a || a.contains(event.relatedTarget) || main.dataset.page === 'maps') return;
    clearTimeout(warmTimer);
    if (!['pointerover', 'focusin'].includes(event.type)) return;
    warmTimer = setTimeout(() => {
      if (!a.isConnected || document.hidden) return;
      const t = Date.parse(new URLSearchParams(a.hash.split('?')[1]).get('time'));
      void prepareLiveMap(place, Number.isFinite(t) ? t : null).catch(() => {});
    }, 220);
  }
  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout'])
    document.addEventListener(event, warm);
  $('.skip').onclick = () => main.focus();
  $('#search').innerHTML = icon('search');
  $('#search').onclick = search;
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key === 'ArrowLeft' && !$('#dialog').open && $('#breadcrumb a')) {
      e.preventDefault();
      $('#breadcrumb a').click();
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (!$('#dialog').open) search();
    }
  });
  $('#dialog').addEventListener('click', (e) => {
    if (e.target.closest('.dialog-close') || e.target === $('#dialog')) $('#dialog').close();
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) {
      ctx?.close();
      weather.dispose();
    }
  });
  await route();
}

start().catch((error) => {
  main.innerHTML = failBox(error.message, '重新启动');
  $('.retry', main).onclick = () => location.reload();
});
