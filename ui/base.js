import { symbols } from './symbols.js';
export const HOUR = 3600000;
export function fmtNum(n, dec = 0) {
  if (!Number.isFinite(n)) return '—';
  const number = n.toFixed(dec);
  return Number(number) === 0 ? (0).toFixed(dec) : number;
}
export const escape = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
export const isoDay = (t) => new Date(new Date(t).getTime() + 8 * HOUR).toISOString().slice(0, 10);
export function dateText(t, opts = {}) {
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', ...opts }).format(new Date(t));
}
const clockFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' });
export const clockTime = (t) => clockFormatter.format(new Date(t));
export const md = (t) => dayFormatter.format(new Date(t));
export const validText = (t) => md(t) + ' ' + clockTime(t);
export const windDir = (d) =>
  Number.isFinite(d)
    ? ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round(d / 45) % 8] + '风'
    : '风向不定';
export const $ = (q, el = document) => el.querySelector(q);
export const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const paths = {
  ...symbols,
    home: '<path d="M3 10 12 3l9 7v10H15v-6H9v6H3Z"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  tray: '<path d="M12 2v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  out: '<path d="M7 17 18 6M8 6h10v10"/>',
  cyclone:
    '<path d="M20 4c-5-2-10 1-11 6m-5 10c6 2 10-1 11-6"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  cross: '<path d="m2 18 7-9 4 5 4-8 5 12H2Z"/>',
  trend: '<path d="m3 17 6-7 5 4 7-9m-6 0h6v6"/>',
};
export function icon(n, size = 18) {
  return (
    '<svg class="icon" aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[n] || '') +
    '</svg>'
  );
}
export function wxIcon(condition, night = false) {
  const c = condition || '';
  if (!c || c === '暂无') return '<span class="wx-missing" aria-label="天气现象缺测">—</span>';
  if (c.includes('雷')) return icon('thunder',22);
  if (c.includes('雪')) return icon('snow',22);
  if (c.includes('雨')) return icon('rain',22);
  if (c.includes('雾')) return icon('fog',22);
  if (c === '晴') return icon(night ? 'moon' : 'sun',22);
  if (c.includes('多云')) return icon(night ? 'cloudyNight' : 'forecast',22);
  return icon('cloud',22);
}
export function get(url, signal) {
  return requestJson(url, { signal });
}
export async function requestJson(url, options) {
  const res = await fetch(url, options);
  let data;
  try {
    data = await res.json();
  } catch {
    throw Error('数据格式异常');
  }
  if (!res.ok) throw Error(data.error || '资料暂不可用');
  return data;
}
export function failBox(msg, action = '重试') {
  return (
    '<div class="empty" role="status"><strong>暂时无法读取</strong><p>' +
    escape(msg) +
    '</p><button class="btn retry">' +
    icon('refresh', 15) +
    escape(action) +
    '</button></div>'
  );
}
export function context() {
  let active = true;
  const cleanups = [],
    controller = new AbortController();
  return {
    get active() {
      return active;
    },
    signal: controller.signal,
    onClose: (f) => cleanups.push(f),
    close() {
      active = false;
      controller.abort();
      for (const f of cleanups) f();
    },
  };
}
export function announce(t) {
  $('#announce').textContent = t;
}
export function openDialog(html, after) {
  const d = $('#dialog');
  if (d.open) d.close();
  $('#dialog-body').innerHTML = html;
  const title = $('h2', d);
  if (title) {
    if (!title.id) title.id = 'modal-title';
    d.setAttribute('aria-labelledby', title.id);
  } else d.removeAttribute('aria-labelledby');
  d.showModal();
  $('#dialog-body').scrollTop = 0;
  d.scrollTop = 0;
  after?.(d);
}
export const closeButton = () =>
  '<button class="iconbtn dialog-close" aria-label="关闭">' + icon('close') + '</button>';
export function safeLink(url, text) {
  return /^https:\/\//.test(url)
    ? '<a class="textlink" target="_blank" rel="noopener noreferrer" href="' +
        escape(url) +
        '">' +
        escape(text) +
        icon('out', 13) +
        '</a>'
    : '';
}
import { automaticLayers, pressureLevels, nativeHeightLevels } from '../shared/levels.mjs';
import { satelliteChannels } from '../shared/satellite.mjs';
export const layerNames = {
  ...automaticLayers,
  wind10: '离地 10 米风场',
  wind850: '850 hPa 风场',
  temp850: '850 hPa 气温',
  temp2: '离地 2 米气温',
  height500: '500 hPa 位势高度',
  pressure: '海平面气压',
  moisture700: '700 hPa 相对湿度',
  rainDay: '日累计降水',
  rain4h: '过去 4 小时累计降水',
  satellite: '卫星云图',
  radar: '区域雷达 · 台湾近海',
  cmaRadar: '雷达回波原图',
  cmaChart: '天气分析原图',
  cmaSatellite: '风云四号B星云图',
  track: '台风路径',
  climate: '平均海平面气压',
  zonal: '纬向平均气压',
};
export const layerUnit = {
  wind10: 'm/s',
  wind850: 'm/s',
  temp850: '℃',
  temp2: '℃',
  height500: 'm',
  pressure: 'hPa',
  moisture700: '%',
  rainDay: 'mm',
  rain4h: 'mm',
  climate: 'hPa',
  zonal: 'hPa',
};
for (const level of pressureLevels) {
  for (const [variable, name, unit] of [
    ['wind', '风场', 'm/s'],
    ['temp', '气温', '℃'],
    ['moisture', '相对湿度', '%'],
    ['omega', '垂直速度（ω）', 'Pa/s'],
    ['vort', '相对涡度', '10⁻⁵ s⁻¹'],
    ['specific', '比湿', 'g/kg'],
    ['flux', '水汽通量', 'kg/(m·s·hPa)'],
  ]) {
    layerNames[variable + level] = level + ' hPa ' + name;
    layerUnit[variable + level] = unit;
  }
}
for (const level of nativeHeightLevels) {
  layerNames['height' + level] = level + ' hPa 位势高度';
  layerUnit['height' + level] = 'm';
}
layerNames.rainRate = '预报降水率';
layerNames.omega700='700 hPa 垂直速度（ω）';
layerUnit.omega700='Pa/s';
layerNames.div200='200 hPa 水平散度';
layerNames.div850 = '850 hPa 水平散度';
layerUnit.div850 = '10⁻⁵ s⁻¹';
layerUnit.div200='10⁻⁵ s⁻¹';
layerUnit.rainRate = 'mm/h';

Object.assign(layerNames, {
  heightWide500: '欧亚及西太平洋 · 500 hPa 位势高度',
  precipTotal: '起报以来累计降水量',
  precipPhase: '近地降水相态',
  precipitableWater: '整层可降水量',
  cloudTopTemperature: 'B13 红外亮温',
  cmaRadar: '中央气象台雷达 · 全国及各站',
});
Object.assign(layerUnit, {
  heightWide500: 'm',
  radar: 'dBZ',
  precipTotal: 'mm',
  precipPhase: '',
  precipitableWater: 'mm',
  cloudTopTemperature: '℃',
});
for (const [key, c] of Object.entries(satelliteChannels)) layerNames[key] = '葵花9号 · ' + c.label;
