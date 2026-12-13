'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { _electron } = require('playwright-core');
const { checkLayoutPlayback } = require('./check-layout-playback.cjs');

async function mainPage(app) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const main = app.windows().find((page) => /^http:\/\/127\.0\.0\.1:\d+\//.test(page.url()));
    if (main) return main;
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  throw new Error('没有找到由观象本地服务加载的应用主窗');
}

async function checkDesktop() {
  const project = path.resolve(__dirname, '..');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'guanxiang-desktop-check-'));
  let app;
  try {
    app = await _electron.launch({
      executablePath: process.env.GUANXIANG_TEST_EXE || require('electron'),
      args: [
        ...(process.env.GUANXIANG_TEST_EXE ? [] : [project]),
        '--qa-data', profile, '--ui-qa-hidden', '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling', '--disable-gpu',
      ],
      env: { ...process.env, GUANXIANG_PROFILE: profile },
      timeout: 45000,
    });
    const window = await mainPage(app);
    const errors = [];
    window.on('pageerror', (error) => errors.push(error.message));
    await window.locator('#dial').waitFor();
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().some(w=>w.isVisible())),false);
    assert.equal(await window.locator('.cn-link').count(),3);
    await window.locator('.to-forecast').click();
    await window.locator('#hour-chart svg, .offline-case').first().waitFor({ timeout: 60000 });
    if (!(await window.locator('#hour-chart svg').count())) await window.locator('.retry').click();
    await window.locator('#hour-chart svg').waitFor({ timeout: 60000 });
    assert.ok((await window.locator('.day-row').count()) >= 9);
    await window.keyboard.press('Control+k');
    await window.locator('#place-query').fill('环翠');
    await window.locator('#results button').first().click();
    await window.locator('.brand').click();
    await window.locator('[data-nav=cases]').click();
    await window.locator('.event-row[href="#/cases/2023-c3"]').click();
    await window.locator('.event-sections').getByRole('link',{name:'越过渤海的冷流雪'}).click();
    await window.locator('.case-local summary').click();
    assert.equal(await window.locator('.case-local tbody tr').count(), 24);
    assert.equal(await window.locator('.map-panel').count(), 1);
    assert.equal(await window.locator('#play').getAttribute('aria-pressed'), 'false');
    await window.locator('#play').click();
    await window.waitForFunction(() => document.querySelector('#play').getAttribute('aria-pressed') === 'true');
    const first = await window.locator('#frame-slider').inputValue();
    await window.waitForFunction(ix => document.querySelector('#frame-slider').value !== ix, first);
    await window.getByRole('button', { name: '暂停时间轴' }).click();
    for (const count of [1, 2, 4, 1]) {
      await window.getByRole('button', { name: {1: '单图', 2: '双图', 4: '四图'}[count], exact: true }).click();
      await window.waitForFunction(expected => {
        const panels = [...document.querySelectorAll('.map-panel')];
        return panels.length === expected && panels.every(panel => {
          const rect = panel.querySelector('.map-body').getBoundingClientRect();
          return Math.abs(rect.height - rect.width * 9 / 16) < 1 && panel.querySelector('.map-source').textContent.trim();
        });
      }, count);
    }
    const initialTime = await window.locator('#frame-time').innerText();
    await window.locator('#next-frame').click();
    await window.waitForFunction(previous => document.querySelector('#frame-time').textContent !== previous, initialTime);
    const slider = window.locator('#frame-slider');
    await slider.press('End');
    await window.locator('#play').click();
    await window.waitForFunction(() => document.querySelector('#frame-slider').value === '1');
    await slider.press('Home');
    assert.equal(await window.locator('#play').getAttribute('aria-pressed'), 'false');
    await new Promise(resolve => setTimeout(resolve, 1400));
    assert.equal(await slider.inputValue(), '0');
    await window.locator('.guide-switch').click();
    assert.equal(await window.locator('.guide-switch').getAttribute('aria-pressed'), 'false');
    assert.equal(await window.locator('.reading').count(), 1);
    await window.locator('.brand').click();
    await window.locator('[data-nav=cases]').click();
    await window.locator('.event-row[href="#/cases/2021-c2"]').click();
    await window.locator('.event-sections').getByRole('link',{name:'郑州一小时的极端雨强'}).click();
    await window.waitForFunction(() => document.querySelector('#frame-slider')?.max === '60');
    const floodSlider = window.locator('#frame-slider');
    await floodSlider.press('Home');
    await window.locator('#next-frame').click();
    await window.waitForFunction(() => document.querySelector('#frame-time').textContent.includes('7/19 00:00'));
    assert.equal(await floodSlider.getAttribute('aria-valuetext'), '7/19 00:00');
    assert.equal(await window.locator('#play').getAttribute('aria-pressed'), 'false');
    assert.equal(await window.locator('.time-mark').count(), 37);
    const speed = window.getByRole('combobox', {name:'播放速度'});
    await speed.selectOption('2');
    assert.equal(await floodSlider.getAttribute('aria-valuetext'), '7/19 00:00');
    assert.equal(await window.locator('#play').getAttribute('aria-pressed'), 'false');
    await window.locator('#play').click();
    await window.waitForFunction(() => document.querySelector('#frame-slider').value === '25', undefined,
      { timeout: 18000, polling: 50 }).catch(async error => {
      const state = await window.evaluate(() => ({
        selected: document.querySelector('#frame-slider').value,
        stamp: document.querySelector('#frame-time').textContent,
        running: document.querySelector('#play').getAttribute('aria-pressed'),
        speed: document.querySelector('#playback-rate').value,
        hidden: document.hidden,
        maps: [...document.querySelectorAll('.map-panel')].map(p => [
          p.dataset.layer, p.querySelector('.map-message').textContent,
        ]),
      }));
      throw new Error('Playback did not reach 7/19 21:00. ' + JSON.stringify(state), {cause:error});
    });
    await speed.selectOption('0.5');
    assert.equal(await window.locator('#play').getAttribute('aria-pressed'), 'true');
    await floodSlider.press('Home');
    assert.equal(await window.locator('#play').getAttribute('aria-pressed'), 'false');
    await window.waitForFunction(() => document.querySelector('#frame-time').textContent.includes('7/18 20:00'));
    await floodSlider.scrollIntoViewIfNeeded();
    const bounds = await floodSlider.boundingBox();
    // Sample the displayed map on real input events while the mouse is still down.
    await window.evaluate(() => {
      const range = document.querySelector('#frame-slider'), title = document.querySelector('#frame-time');
      const samples = new Set();
      const record = () => samples.add(title.textContent);
      range.addEventListener('input', record);
      window.addEventListener('pointerup', () => {
        range.removeEventListener('input', record);
        range.dataset.scrubSamples = String(samples.size);
      }, {once:true});
    });
    const x = value => bounds.x + 8 + value / 60 * (bounds.width - 16), y = bounds.y + bounds.height / 2;
    await window.mouse.move(x(0), y);
    await window.mouse.down();
    await window.mouse.move(x(60), y, {steps:42});
    await window.mouse.move(x(40), y, {steps:20});
    await window.mouse.up();
    await window.waitForFunction(() => document.querySelector('#frame-time').textContent.includes('7/20 12:00'));
    assert(Number(await floodSlider.getAttribute('data-scrub-samples')) >= 2);
    assert.equal(await window.locator('#play').getAttribute('aria-pressed'), 'false');
    let releaseLayer;
    const held = new Promise(resolve => { releaseLayer = resolve; });
    const slowLayer = '**/henan-2021/moisture700-52.json';
    await window.route(slowLayer, async route => {
      await held;
      await route.continue().catch(() => {});
    });
    try {
      await window.getByRole('button', {name:'四图', exact:true}).click();
      await window.waitForFunction(() => {
        const panels = [...document.querySelectorAll('.map-panel')];
        return panels.length === 4 && panels.slice(0,3).every(p => p.querySelector('.map-source').textContent.includes('7/20 12:00')) &&
          !panels[3].dataset.layer && !panels[3].querySelector('.map-source').textContent;
      });
      await window.locator('#next-frame').click();
      await window.waitForFunction(() => [...document.querySelectorAll('.map-source')].every(e => e.textContent.includes('7/20 13:00')));
    } finally {
      releaseLayer();
      await window.unroute(slowLayer);
    }
    const playback = await checkLayoutPlayback(window);
    console.log('Playback', playback);
    await window.locator('.brand').click();
    await window.locator('[data-nav=typhoons]').click();
    await window.locator('.storm-tabs button:last-child').click();
    await window.locator('.storm-fix').waitFor();
    await window.locator('.storm-year select').selectOption('2021');
    await window.locator('.storm-choice select').selectOption('2106');
    await window.locator('.storm-time select').selectOption('5');
    await window.locator('.storm-next').click();
    assert.equal(await window.locator('.storm-time select').inputValue(), '6');
    await window.locator('#settings-nav').click();
    await window.locator('[data-value="dark"]').click();
    await window.waitForFunction(() => document.documentElement.dataset.theme==='dark');
    await window.locator('#breadcrumb a').click();
    await window.locator('.storm-fix').waitFor();
    assert.equal(await window.locator('.storm-time select').inputValue(), '6');
    assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.isVisible())),false);
    assert.deepEqual(errors, []);
    console.log('区县预报、地点搜索、地图布局及循环回放检查通过');
  } finally {
    if (app) await app.close();
    const resolved = path.resolve(profile);
    if (
      path.dirname(resolved) === path.resolve(os.tmpdir()) &&
      path.basename(resolved).startsWith('guanxiang-desktop-check-')
    ) {
      await fs.rm(resolved, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}
checkDesktop().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
