'use strict';
const { cached, request } = require('./network.cjs');
const places = require('../assets/data/places.json');
const byId = new Map(places.map((p) => [p[0], p]));
const { HOUR: H, orderedRows, daysFrom, outlookAt } = require('../shared/outlook.mjs');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function symbol(code) {
  const c = (code || '').split('_')[0];
  if (!c) return '暂无';
  const a = c.includes('heavy') ? '强' : c.includes('light') ? '小' : '';
  if (c.includes('thunder')) return c.includes('snow') ? '雷雪' : '雷阵雨';
  if (c.includes('sleet')) return '雨夹雪';
  if (c.includes('snow')) return a + (c.includes('shower') ? '阵雪' : '雪');
  if (c.includes('rain')) return a + (c.includes('shower') ? '阵雨' : '雨');
  return (
    { clearsky: '晴', fair: '晴间多云', partlycloudy: '多云', cloudy: '阴', fog: '雾' }[c] || '云量变化'
  );
}
function normalize(payload) {
  const props = payload?.properties;
  if (!Array.isArray(props?.timeseries) || !Number.isFinite(Date.parse(props.meta?.updated_at)))
    throw Error('预报数据格式异常');
  const series = orderedRows(
    props.timeseries.filter(Boolean).map((row) => {
      const d = row.data?.instant?.details || {},
        interval = row.data?.next_1_hours ? 1 : row.data?.next_6_hours ? 6 : null;
      const period = interval ? row.data['next_' + interval + '_hours'] : null;
      return {
        time: row.time,
        temp: num(d.air_temperature),
        wind: num(d.wind_speed),
        direction: num(d.wind_from_direction),
        rh: num(d.relative_humidity),
        pressure: num(d.air_pressure_at_sea_level),
        cloud: num(d.cloud_area_fraction),
        rain: num(period?.details?.precipitation_amount),
        interval,
        code: period?.summary?.symbol_code || null,
        condition: symbol(period?.summary?.symbol_code),
        lo: num(row.data?.next_6_hours?.details?.air_temperature_min),
        hi: num(row.data?.next_6_hours?.details?.air_temperature_max),
      };
    })
  );
  if (series.length < 2) throw Error('预报时次不足');
  return { issued: props.meta.updated_at, series, source: 'MET Norway · Locationforecast' };
}
async function forecast(id) {
  const p = byId.get(id);
  if (!p) throw Error('地点不存在');
  const value = await cached(
    'met-complete-v2:' + id,
    35 * 60000,
    async () => {
      const url =
        'https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=' +
        p[4].toFixed(3) +
        '&lon=' +
        p[5].toFixed(3);
      const res = await request(url),
        expires = Date.parse(res.headers.get('expires') || '') || Date.now() + 35 * 60000;
      return { value: { ...normalize(await res.json()), expiresAt: expires }, expires };
    },
    { stale: 36 * H }
  );
  return { ...outlookAt(value), place: p };
}
module.exports = { forecast, byId, normalize, daysFrom, symbol };
