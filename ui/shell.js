import { $, icon, escape } from './base.js';
import { showSources } from './sources.js';
import { playbackRates } from '../shared/timeline.mjs';
const host = window.guanxiang;
if (host) document.documentElement.dataset.desktop = '';
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const defaults = {
  theme: 'system',
  pinned: true,
  closeBehavior: 'tray',
  recent: [],
  place: '',
  playbackRate: 1,
  version: '0.10.0',
};
function saved(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export const prefs = Object.assign(
  {},
  defaults,
  host ? await host.read() : saved('guanxiang.settings', {})
);
if (!Array.isArray(prefs.recent)) prefs.recent = [];
if (!['light', 'dark', 'system'].includes(prefs.theme)) prefs.theme = 'system';
if (!host) prefs.version = defaults.version;
if (!playbackRates.includes(prefs.playbackRate)) prefs.playbackRate = defaults.playbackRate;
function saveErrorMessage(error) {
  // Electron IPC preserves the filesystem error in the message but drops its code property.
  const code = error?.code || error?.message?.match(/(?:^|:\s+)(E[A-Z]+):/)?.[1];
  if (code === 'ENOSPC' || code === 'EDQUOT' || error?.name === 'QuotaExceededError')
    return '无法保存偏好。请释放存储空间后重试。';
  if (['EACCES', 'EPERM', 'EBUSY', 'EROFS'].includes(code) || error?.name === 'SecurityError')
    return '无法保存偏好。请检查写入权限或文件占用后重试。';
  return '无法保存偏好。请稍后重试。';
}
export async function save(patch) {
  try {
    if (host) await host.save(patch);
    else localStorage.setItem('guanxiang.settings', JSON.stringify({ ...prefs, ...patch }));
    Object.assign(prefs, patch);
    const notice = document.querySelector('.pref-error');
    if (notice) {
      notice.textContent = '';
      notice.className = notice.id === 'announce' ? 'sr' : '';
    }
    apply();
  } catch (error) {
    const note = document.querySelector('#settings-error') || $('#announce');
    note.className = 'notice pref-error';
    note.textContent = saveErrorMessage(error);
    throw error;
  }
}
export async function migrateLocation(byId) {
  if (prefs.place) return;
  const place = saved('guanxiang.place', ''),
    recent = saved('guanxiang.recent', []);
  if (byId.has(place))
    await save({
      place,
      recent: Array.isArray(recent) ? recent.filter((id) => byId.has(id)).slice(0, 5) : [],
    }).catch(() => {});
}
function apply() {
  document.documentElement.dataset.theme =
    prefs.theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : prefs.theme;
  const night = document.documentElement.dataset.theme === 'dark';
  $('.brand img').src = night ? '/assets/brand/app-icon-dark-32.png' : '/assets/brand/app-icon-32.png';
}
apply();
systemTheme.addEventListener('change', apply);
$('#settings-nav').insertAdjacentHTML('afterbegin', icon('settings', 18));
if (host) {
  const button = $('#tray');
  button.hidden = false;
  button.innerHTML = icon('tray', 17) + '托盘';
  button.onclick = () =>
    host.hide().catch((error) => {
      $('#announce').textContent = error.message;
    });
}
const pendingSettings = new Map();
let settingsQueue = Promise.resolve();

export function bindPreferenceSelect(select, key, { parse = String, onValue } = {}) {
  const reflect = (value) => {
    if (!select.isConnected) return;
    select.value = String(value);
    onValue?.(value);
  };
  const pending = pendingSettings.get(key);
  if (pending) pending.reflect = reflect;
  reflect(pending?.value ?? prefs[key]);
  select.onchange = () => {
    const change = { value: parse(select.value), reflect };
    pendingSettings.set(key, change);
    onValue?.(change.value);
    settingsQueue = settingsQueue.then(async () => {
      try {
        await save({ [key]: change.value });
      } catch {
        // save reports the error and retains the last persisted preference.
      }
      if (pendingSettings.get(key) === change) {
        pendingSettings.delete(key);
        if (prefs[key] !== change.value) change.reflect(prefs[key]);
      }
    });
  };
}

function preference(key, title, values) {
  return `<div class="preference"><span>${title}</span>
    <div class="cn-switch" role="group" aria-label="${title}" data-setting="${key}">
    ${values.map(([value, label]) => `<button data-value="${value}">${label}</button>`).join('')}
    </div></div>`;
}

export function showSettings({ main }) {
  main.innerHTML = `<div class="settings-page">
    <section class="settings-card panel">
      ${preference('theme', '主题', [
        ['system', '跟随系统'],
        ['light', '浅色'],
        ['dark', '深色'],
      ])}
      ${
        host
          ? preference('closeBehavior', '关闭窗口时', [
              ['tray', '进入托盘'],
              ['quit', '退出应用'],
            ])
          : ''
      }
      <div id="settings-error" role="status"></div>
    </section>
    <section class="settings-card panel about">
      <img src="/assets/brand/portrait.png" width="84" height="84" alt="">
      <div><h2>MeteoDial · 观象</h2><p>Cinna · ${escape(prefs.version)}</p></div>
      <button type="button" class="btn" id="sources">${icon('db', 16)}数据来源</button>
    </section>
    ${host ? '<button class="btn" id="quit-app">退出应用</button>' : ''}
  </div>`;
  for (const group of main.querySelectorAll('[data-setting]')) {
    const key = group.dataset.setting;
    const reflect = (value) => {
      for (const button of group.querySelectorAll('button'))
        button.setAttribute('aria-pressed', String(button.dataset.value === value));
    };
    const pending = pendingSettings.get(key);
    if (pending) pending.reflect = reflect;
    reflect(pending?.value ?? prefs[key]);
    group.onclick = (e) => {
      const button = e.target.closest('button');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      const change = { value: button.dataset.value, reflect };
      pendingSettings.set(key, change);
      reflect(change.value);
      settingsQueue = settingsQueue.then(async () => {
        await save({ [key]: change.value }).catch(() => {});
        if (pendingSettings.get(key) === change) {
          pendingSettings.delete(key);
          change.reflect(prefs[key]);
        }
      });
    };
  }
  $('#sources').onclick = showSources;
  if (host) $('#quit-app').onclick = () => host.quit();
}
