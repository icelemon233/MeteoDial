'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { frameStops } = require('../shared/timeline.mjs');
const { bestTrack, atFix, normalizeTrack } = require('../ui/tracks.js');
const { createArchiveIndex } = require('../ui/archive-index.js');
const { fillComparison, layerFamily } = require('../ui/map-workspace.js');
const { change } = require('../ui/weather-actions.js');
const archive = require('../assets/data/disasters.json');
const catalog = require('../assets/data/catalog.json');
const { byId } = require('../server/weather.cjs');

test('全景和专题在同一个事件下检索，连写年份与地名可直接查找', () => {
  const select = createArchiveIndex(archive.events, byId, catalog);
  assert.equal(select({}).count, archive.events.length);
  assert.equal(select({ topics: true }).count, archive.events.filter((e) => e.chapters?.length).length);
  for (const query of ['2021年河南暴雨', '２０２１ 郑州 内涝', '郑州一小时的极端雨强']) {
    const hit = select({ query, topics: true });
    assert.equal(hit.count, 1, query);
    assert.equal(hit.groups.get(2021)[0].id, '2021-c2');
  }
  assert.equal(select({ query: '郑州一小时的极端雨强', year: '2008' }).count, 0);
  for (const chapter of catalog) {
    if (!archive.events.some((e) => e.chapters?.includes(chapter.id))) continue;
    assert.ok(select({ query: chapter.title }).count > 0, chapter.id);
  }
});

test('四图补位跳过已有图层并保留手动设置', () => {
  const first = ['moisture700', 'rainRate', 'height500', 'moisture700'];
  const pool = [...first, 'wind850', 'wind10'];
  fillComparison(first, 1, 4, pool, new Set([0]));
  assert.deepEqual(first, ['moisture700', 'rainRate', 'height500', 'wind850']);
  const second = ['wind850', 'wind850', 'moisture700', 'rainRate'];
  fillComparison(second, 1, 4, pool, new Set([2, 3]));
  assert.deepEqual(second, ['wind850', 'height500', 'moisture700', 'rainRate']);
  const pinned = ['wind10', 'wind10', 'wind850', 'height500'];
  fillComparison(pinned, 1, 4, pool, new Set([1]));
  assert.equal(pinned[1], 'wind10');
  assert.equal(layerFamily('radar-chinaall'), 'cmaRadar');
  assert.equal(layerFamily('chart-500'), 'cmaChart');
  assert.equal(layerFamily('fy4b'), 'cmaSatellite');
  assert.equal(layerFamily('wind10'), 'wind10');
});

test('历史定位不会带入当前预报，时次去重排序，拒绝编号不符', () => {
  const make = (t) => ({ time: new Date(t * 36e5).toISOString(), lon: 124, lat: 18 });
  const doc = {
    id: 'x',
    active: true,
    analyses: [make(6), make(0), make(6), { ...make(3), lat: 100 }],
    forecasts: [make(12), make(9), make(6), make(12)],
  };
  const storm = normalizeTrack(doc, 'x');
  assert.equal(storm.analyses.length, 2);
  assert.equal(atFix(storm, 0).forecasts.length, 0);
  assert.deepEqual(atFix(storm, 1).forecasts, [make(9), make(12)]);
  assert.deepEqual(normalizeTrack({ ...doc, active: false }, 'x').forecasts, []);
  assert.throws(() => normalizeTrack(doc, 'missing'), /编号/);
  assert.throws(() => normalizeTrack({ ...doc, analyses: [] }, 'x'), /定位/);
});

test('逐年读取全部离线台风，定位次序与原始记录、时间轴一致', () => {
  const years = require('../assets/data/typhoons/index.json').years;
  let total = 0;
  for (const year of years) {
    const f = path.join(__dirname, '../assets/data/typhoons', year + '.json.gz');
    const entries = JSON.parse(gunzipSync(fs.readFileSync(f)));
    for (const item of entries) {
      const track = normalizeTrack(bestTrack(item), item.id);
      const timeline = frameStops(track.analyses.map((p) => Date.parse(p.time)));
      assert.equal(timeline.length, item.points.length, year + ' ' + item.id);
      assert.ok(timeline.every((t, i) => (i === 0 ? t === 0 : t > timeline[i - 1])));
      assert.equal(track.forecasts.length, 0);
      total++;
    }
  }
  assert.ok(total > 1900);
});

test('温度变化只取未来 24 小时，不把末端六小时雨量算成单小时降水', () => {
  const start = Date.parse('2025-12-13T15:00Z');
  const row = (h, rain = 0) => ({
    time: new Date(start + h * 36e5).toISOString(),
    temp: 0,
    condition: '雨',
    rain,
    interval: 6,
  });
  assert.equal(change([]), null);
  assert.match(change([row(0), row(6, 3)]).detail, /6 小时/);
  assert.equal(change([row(0), row(28, 6)]).at, row(0).time);
});

test('推荐的历史专题使用最近的已归档参考点，失效章节没有入口', () => {
  const { closestChapter } = require('../ui/archive-index.js');
  const local = closestChapter(archive.events, catalog, byId.get('110101'));
  assert.equal(local.chapter.id, 'front');
  assert.equal(local.event, '2022-s3');
  assert.equal(closestChapter(archive.events, catalog, byId.get('371002')).chapter.id, 'bohai');
  assert.equal(closestChapter([], catalog, byId.get('371002')), undefined);
  for (const chapter of catalog) {
    assert.ok(fs.existsSync(path.join(__dirname, '../assets/cases', chapter.id, 'cover.jpg')));
  }
});
