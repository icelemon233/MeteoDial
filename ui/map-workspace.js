import { $, $$, icon, layerNames, escape, openDialog, closeButton } from './base.js';
import { playbackRates } from '../shared/timeline.mjs';
import { cmaDefaults, cmaProducts } from './cma-maps.js';

const quickNames = {
  autoUpper: '高空形势',
  autoTransport: '输送层风',
  autoMoisture: '湿度场',
  autoNear: '近地风',
  temp2: '近地气温',
  rainRate: '降水率',
  rain4h: '4 小时降水',
  pressure: '海平面气压',
  height500: '500 hPa 高度',
  moisture700: '700 hPa 湿度',
  wind10: '10 米风场',
  cmaRadar: '雷达',
  cmaChart: '天气分析',
  cmaSatellite: '风云四号',
  radar: '台湾近海',
};
const glyph = (key) =>
  /wind|Near|Transport/.test(key)
    ? 'wind'
    : /moisture|specific|Moisture|rain/i.test(key)
      ? 'drop'
      : /temp/.test(key)
        ? 'temp'
        : /rain|radar/i.test(key)
          ? 'grid'
          : /satellite/i.test(key)
            ? 'cloud'
            : 'layers';

export function layerFamily(key) {
  const product = cmaProducts.get(key);
  if (!product) return key;
  return product.kind === 'chart'
    ? 'cmaChart'
    : product.kind === 'satellite'
      ? 'cmaSatellite'
      : 'cmaRadar';
}

const switchButton = (key, label, on) =>
  `<button ${key} aria-pressed="${on}" class="${on ? 'on' : ''}">${label}</button>`;
export function mapWorkspace({ event, sections, region, period, guide }) {
  const modes = `<div class="seg mode-tabs" role="group" aria-label="时次类型">
    ${switchButton('data-mode="forecast"', '模式预报', true)}
    ${switchButton('data-mode="observation"', '观测回放', false)}
  </div>`;
  const layouts = [
    [1, '单图'],
    [2, '双图'],
    [4, '四图'],
  ];
  return `<section class="map-stage" aria-label="${event ? '过程回放' : '天气图'}">
    <div class="map-heading">
      ${event ? sections : modes}
      <div class="layer-picks" role="group" aria-label="常用图层"></div>
      <button class="btn all-layers" aria-haspopup="dialog">${icon('layers', 16)}全部图层</button>
      <div class="seg map-layout" role="group" aria-label="地图布局">
        ${layouts.map(([n, label]) => switchButton('data-count="' + n + '"', label, n === 1)).join('')}
      </div>
      <button class="iconbtn focus-map" title="专注读图" aria-label="专注读图" aria-pressed="false">${icon('expand')}</button>
    </div>
    <div class="map-toolbar">
      <span class="atlas-region" title="${escape(region)}">${icon('globe', 16)}${escape(region)}</span>
      <span id="frame-time"></span>
      ${event ? `<span class="map-period">${escape(period)}</span>` : ''}
      <button class="btn guide-switch" aria-pressed="${guide}" title="切换读图标注">${icon('eye', 16)}标注<span class="switch ${guide ? 'on' : ''}"></span></button>
      <div class="zoom">
        <button aria-label="缩小地图" title="缩小地图">${icon('minus', 15)}</button>
        <button aria-label="放大地图" title="放大地图">${icon('plus', 15)}</button>
        <button aria-label="还原地图范围和选点" title="还原地图范围和选点">${icon('focus', 15)}</button>
      </div>
    </div>
    <div class="plot-space"><div class="map-grid" data-count="1"></div></div>
    <div class="timeline panel">
      <button id="play" aria-label="播放时间轴" aria-pressed="false">${icon('play', 17)}</button>
      <button class="iconbtn" id="prev-frame" aria-label="上一时次" title="上一时次">${icon('left', 16)}</button>
      <div class="timeline-track">
        <input id="frame-slider" type="range" aria-label="地图有效时刻" min="0" max="0" value="0">
        <span class="time-preview" aria-hidden="true"></span>
        <div class="time-ruler" id="time-ticks" aria-hidden="true"></div>
      </div>
      <button class="iconbtn" id="next-frame" aria-label="下一时次" title="下一时次">${icon('right', 16)}</button>
      <select id="playback-rate" aria-label="播放速度" title="播放速度">${playbackRates
        .map((rate) => '<option value="' + rate + '">' + rate + '×</option>')
        .join('')}</select>
    </div>
  </section><div id="reading"></div>`;
}

// Keep native per-panel controls for comparisons. The same underlying layer
// change action also drives the simple single-map buttons and the layer finder.
export function bindWorkspace({ main, ctx, archive, groups, choose, pause, panelList, keys }) {
  const picks = $('.layer-picks', main);
  const all = $('.all-layers', main);
  const stage = $('.map-stage', main);
  const grid = $('.map-grid', main);
  const focus = $('.focus-map', main);
  const list = () => {
    if (archive) return { 本过程可用图层: archive };
    const obs = stage.dataset.mode === 'observation';
    return Object.fromEntries(
      Object.entries(groups).filter(([name]) => ['中央气象台', '卫星与区域雷达'].includes(name) === obs)
    );
  };
  let previous = '';
  function sync() {
    const layers = keys();
    const observing = stage.dataset.mode === 'observation';
    const single = panelList.length === 1;
    const first = layerFamily(layers[0]);
    const fast = archive
      ? archive.slice(0, 4)
      : stage.dataset.mode === 'observation'
        ? ['cmaRadar', 'cmaChart', 'cmaSatellite', 'radar']
        : ['autoUpper', 'autoTransport', 'autoMoisture', 'temp2'];
    const signature = [panelList.length, fast.join(), first, stage.dataset.mode].join(':');
    if (signature === previous) return;
    previous = signature;
    if (!archive) {
      for (const group of $$('optgroup', grid)) {
        const observation = ['中央气象台', '卫星与区域雷达'].includes(group.label);
        group.disabled = group.hidden = observation !== observing;
      }
    }
    picks.hidden = !single;
    all.hidden = !single;
    if (!single) return;
    if (!fast.includes(first)) fast[fast.length - 1] = first;
    const lastFocus = document.activeElement?.dataset.quick;
    picks.innerHTML = fast
      .map((k) =>
        switchButton(
          'data-quick="' + escape(k) + '" title="' + escape(layerNames[k]) + '"',
          icon(glyph(k), 16) + '<span>' + escape(quickNames[k] || layerNames[k]) + '</span>',
          first === k
        )
      )
      .join('');
    if (lastFocus)
      $$('button', picks)
        .find((b) => b.dataset.quick === lastFocus)
        ?.focus({ preventScroll: true });
  }
  function select(key) {
    if (!ctx.active || !panelList.length || key === layerFamily(keys()[0])) return;
    choose(cmaDefaults[key] || key);
  }
  picks.onclick = (e) => {
    const b = e.target.closest('[data-quick]');
    if (b) select(b.dataset.quick);
  };
  all.onclick = () => {
    pause();
    const active = layerFamily(keys()[0]);
    const groups = Object.entries(list());
    openDialog(
      `<div class="modal-head"><h2>选择图层</h2>${closeButton()}</div>
      <div class="search-input">${icon('search', 17)}<input id="layer-search" type="search" aria-label="搜索图层" placeholder="搜索图层或气压高度"></div>
      <div class="layer-options"></div>`,
      (dlg) => {
        const input = $('#layer-search', dlg),
          box = $('.layer-options', dlg);
        function update() {
          const query = input.value.trim().toLowerCase().replace(/\s+/g, '');
          box.innerHTML =
            groups
              .map(([name, options]) => {
                const matches = options.filter((k) =>
                  (name + layerNames[k] + k).toLowerCase().replace(/\s+/g, '').includes(query)
                );
                if (!matches.length) return '';
                return `<section><h3>${escape(name)}</h3><div>${matches
                  .map((k) =>
                    switchButton('data-choice="' + escape(k) + '"', escape(layerNames[k]), k === active)
                  )
                  .join('')}</div></section>`;
              })
              .join('') || '<p class="loading">没有匹配的图层</p>';
          box.scrollTop = 0;
        }
        input.oninput = update;
        input.onkeydown = (e) => {
          if (e.key === 'Escape' && !e.isComposing) {
            e.preventDefault();
            dlg.close();
            return;
          }
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            $('button', box)?.click();
          }
        };
        box.onclick = (e) => {
          const button = e.target.closest('[data-choice]');
          if (!button) return;
          dlg.close();
          select(button.dataset.choice);
        };
        update();
        input.focus();
      }
    );
  };
  function toggleFocus() {
    const active = main.classList.toggle('focused-map');
    focus.setAttribute('aria-pressed', String(active));
    focus.title = active ? '退出专注读图（Esc）' : '专注读图';
    focus.setAttribute('aria-label', focus.title);
    focus.innerHTML = icon(active ? 'shrink' : 'expand');
    main.scrollTop = 0;
  }
  focus.onclick = toggleFocus;
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !$('#dialog').open && main.classList.contains('focused-map'))
        toggleFocus();
    },
    { signal: ctx.signal }
  );
  // Resizing or delayed labels must not cause another network request.
  // Match plot extents even if a product's color scale wraps to another line.
  // Observe the reserved viewport, never the canvas that we resize inside it.
  const sizes = new ResizeObserver(() => {
    const boxes = $$('.map-viewport', grid);
    if (boxes.length < 2) {
      grid.style.removeProperty('--comparison-width');
      return;
    }
    const width = Math.min(
      ...boxes.map((box) => {
        const rect = box.getBoundingClientRect();
        return Math.min(rect.width, (rect.height * 16) / 9);
      })
    );
    grid.style.setProperty('--comparison-width', Math.max(1, width) + 'px');
  });
  const observer = new MutationObserver(() => {
    sizes.disconnect();
    for (const box of $$('.map-viewport', grid)) sizes.observe(box);
    sync();
  });
  observer.observe(grid, { childList: true });
  // Retain the current selection and the layer finder when space is tight.
  // Never leave a lone action on its own line.
  const heading = $('.map-heading', main);
  let width = 0;
  function fit() {
    width = heading.clientWidth;
    const buttons = $$('button', picks);
    for (const button of buttons) button.hidden = false;
    heading.classList.remove('two-lines');
    const wrapped = () => heading.offsetHeight > 46;
    for (const button of buttons.reverse()) {
      if (!wrapped()) break;
      if (button.getAttribute('aria-pressed') !== 'true') button.hidden = true;
    }
    if (wrapped()) heading.classList.add('two-lines');
  }
  const measured = new ResizeObserver(() => {
    if (width !== heading.clientWidth) fit();
  });
  measured.observe(heading);
  const controls = new MutationObserver(fit);
  controls.observe(picks, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  ctx.onClose(() => {
    observer.disconnect();
    sizes.disconnect();
    measured.disconnect();
    controls.disconnect();
  });
  return sync;
}

// A quick pick may already use one of the hidden panels' defaults.
// Preserve manual choices and reserve those keys before assigning new panels.
export function fillComparison(layers, previousCount, nextCount, pool, fixed) {
  const occupied = new Set(layers.slice(0, previousCount));
  for (let i = previousCount; i < nextCount; i++) if (fixed.has(i)) occupied.add(layers[i]);
  for (let i = previousCount; i < nextCount; i++) {
    if (fixed.has(i)) continue;
    if (occupied.has(layers[i])) layers[i] = pool.find((key) => !occupied.has(key)) || layers[i];
    occupied.add(layers[i]);
  }
}
