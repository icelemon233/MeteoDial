'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { HOUR, outlookAt, daysFrom, isNight, freshStation } = require('../shared/outlook.mjs');
const { readReference, observations } = require('../server/stations.cjs');
const { configureCache, cached } = require('../server/network.cjs');
const hour = Date.parse('2026-01-01T15:00:00Z');
const row = (offset, opts = {}) => ({
  time: new Date(hour + offset * HOUR).toISOString(),
  temp: offset,
  rain: 1,
  interval: 1,
  code: 'fair_night',
  condition: '晴间多云',
  ...opts,
});

test('跨北京时间零点重新切片，缺失的当前时次不使用未来温度', () => {
  const series = [row(2), row(0), row(3), row(2), row(49)];
  const late = outlookAt({ series }, hour + 32 * 60_000);
  assert.equal(late.current.temp, 0);
  assert.equal(late.hourly.length, 3);
  assert.equal(late.daily[0].date, '2026-01-01');
  const night = outlookAt(late, hour + HOUR);
  assert.equal(night.current, null);
  assert.equal(night.daily[0].date, '2026-01-02');
  assert.equal(night.hourly[0].temp, 2);
  assert.equal(outlookAt(night, hour + 2 * HOUR).current.temp, 2);
  assert.throws(() => outlookAt(night, hour + 50 * HOUR), /过期/);
});

test('降水窗口不重复累计、缺测不补零、跨日累计不拆分', () => {
  const [first, second] = daysFrom(
    [
      row(0, { interval: 6 }),
      row(1, { interval: 6 }),
      row(2),
      row(2),
      row(3, { rain: null }),
      row(7, { interval: 6, rain: 2 }),
    ],
    '2026-01-01'
  );
  assert.equal(first.rain, null);
  assert.equal(second.rain, 3);
  assert.equal(second.rainHours, 7);
  assert.equal(second.partial, true);
});

test('昼夜读产品符号，在没有符号时才使用北京时', async () => {
  assert.ok(isNight(row(0)));
  assert.ok(!isNight(row(0, { code: 'clearsky_day' })));
  assert.ok(isNight(row(0, { code: null })));
  const { fmtNum } = await import('../ui/base.js');
  assert.equal(fmtNum(-0.2), '0');
  assert.equal(fmtNum(-0.2, 1), '-0.2');
});

test('官方城市实况只在同站缺报时补位，不能替代仪器观测时次', async () => {
  const match = { id: '54433', km: 8.1 };
  const now = { id: match.id, name: '朝阳', temp: -1.5, time: new Date().toISOString() };
  const direct = { ...now, kind: 'national' };
  const land = await readReference(
    match,
    async () => direct,
    async () => assert.fail('多余请求')
  );
  assert.equal(land, direct);
  const city = await readReference(
    match,
    async () => null,
    async () => now
  );
  assert.equal(city.kind, 'city');
  assert.equal(city.km, 8.1);
  assert.equal(city.timeKind, 'updated');
  assert.equal(
    await readReference(
      match,
      async () => null,
      async () => ({ ...now, id: '54511' })
    ),
    null
  );
  assert.equal(
    await readReference(
      match,
      async () => null,
      async () => ({ ...now, time: row(0).time.replace('2026', '2020') })
    ),
    null
  );
  const fallback = await observations(
    { national: { ...match, km: 150 }, airports: [] },
    async () => assert.fail('远站不替代当地实测'),
    async () => null
  );
  assert.equal(fallback.nationalState, 'out-of-range');
  assert.ok(!freshStation(row(0), hour - 1));
  assert.ok(!freshStation(row(0), hour + 3 * HOUR + 1));
});

test('站号与距离属于同一次定位，精确坐标不出现在请求中', async () => {
  const { pointQuery, stationFor } = await import('../ui/weather-session.js');
  const match = { national: { id: '54433', km: 4.5 }, airports: [{ id: 'ZBAA', km: 17.2 }] };
  assert.equal(String(pointQuery(['110101'], match)), 'id=110101&national=54433&airports=ZBAA');
  const report = { station: { ...row(0), km: 23.1, kind: 'aviation', id: 'ZBAA' } };
  assert.equal(stationFor(report, match, hour).km, 17.2);
  assert.equal(stationFor(report, { ...match, airports: [] }, hour), null);
  assert.equal(stationFor(report, match, hour + 4 * HOUR), null);
});

test('同地点刷新合并请求，越过整点重算，切换地点取消迟到响应', async () => {
  const { weatherSession } = await import('../ui/weather-session.js');
  let now = hour,
    count = 0;
  const read = async (url) => {
    count++;
    if (url.startsWith('/api/station')) return { station: { ...row(0), km: 8 } };
    return { series: [row(0), row(1), row(4)], issued: row(0).time, place: ['110101'] };
  };
  const store = weatherSession(['110101'], null, { read, now: () => now });
  await Promise.all([store.refresh(), store.refresh(true)]);
  assert.equal(count, 2);
  assert.equal(store.snapshot().data.current.temp, 0);
  now += HOUR;
  assert.equal(store.snapshot().data.current.temp, 1);
  now += 3 * HOUR;
  assert.equal(store.snapshot().station, null);
  assert.equal(store.snapshot().data.current.temp, 4);
  store.dispose();
  let release, signal;
  const slow = weatherSession(['110101'], null, {
    read: (url, s) => {
      signal = s;
      return url.includes('forecast')
        ? new Promise((resolve) => {
            release = resolve;
          })
        : { station: null };
    },
  });
  const job = slow.refresh();
  await Promise.resolve();
  slow.dispose();
  assert.equal(signal.aborted, true);
  release({ series: [row(2)] });
  await job;
  assert.equal(slow.snapshot().data, null);
});

test('缓存不可写仍返回刚取回的天气', async () => {
  const testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'meteo-cache-'));
  try {
    const file = path.join(testDir, 'unwritable');
    await fs.writeFile(file, 'owned fixture');
    configureCache(file);
    assert.deepEqual(await cached('x', 500, async () => ({ value: { temp: 0 } })), { temp: 0 });
    assert.equal(await fs.readFile(file, 'utf8'), 'owned fixture');
  } finally {
    await fs.rm(testDir, { recursive: true, force: true });
  }
});

test('定位和搜索使用相同的 100 km 限制，远国家站不抢占附近的航空站', async () => {
  const { matchLocation, matchFromQuery } = require('../server/stations.cjs');
  const { byId } = require('../server/weather.cjs');
  const { pointQuery, stationFor, weatherSession } = await import('../ui/weather-session.js');
  const reference = byId.get('542522');
  const located = matchLocation(reference[4], reference[5]);
  const manual = matchFromQuery(reference, new URLSearchParams());
  assert.ok(located.national.km > 100 && located.airports.some((s) => s.km <= 100));
  const query = pointQuery(reference, located);
  assert.equal(query.get('national'), 'none');
  assert.equal(query.has('lat') || query.has('lon'), false);
  const nearest = matchFromQuery(reference, query);
  const unexpected = async () => {
    throw Error('Distant station must not be read');
  };
  let landCalls = 0;
  const land = async () => {
    landCalls++;
    return unexpected();
  };
  const air = async (matches) => ({
    ...row(0),
    id: matches[0].id,
    kind: 'aviation',
    km: matches[0].km ?? null,
  });
  const reports = await Promise.all([
    observations(manual, land, air),
    observations(nearest, land, air),
  ]);
  assert.equal(landCalls, 0);
  assert.deepEqual(stationFor(reports[0], null, hour), stationFor(reports[1], located, hour));
  assert.equal(stationFor(reports[1], located, hour).id, 'ZUAL');
  const session = weatherSession(reference, located);
  assert.equal(session.cityQuery.get('national'), located.national.id);
  session.dispose();
  assert.equal(
    pointQuery(reference, { national: { id: '55228', km: 100 }, airports: [] }).get('national'),
    '55228'
  );
});
