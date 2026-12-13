const jma = 'https://www.jma.go.jp/jma/jma-eng/jma-center/rsmc-hp-pub-eg/besttrack.html';
export function bestTrack(s) {
  return {
    id: s.id,
    name: s.name || s.id,
    source: '日本气象厅 RSMC 东京',
    url: jma,
    forecasts: [],
    analyses: s.points.map(([h, lon, lat, grade, pressure, kt]) => ({
      time: new Date(h * 36e5).toISOString(),
      lon,
      lat,
      grade,
      pressure,
      wind: kt == null ? null : kt * 0.514444,
    })),
  };
}

const inRange = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit;
function positions(rows) {
  const byTime = new Map();
  for (const p of rows || []) {
    const t = Date.parse(p?.time);
    if (!Number.isFinite(t) || !inRange(p.lon, 180) || !inRange(p.lat, 90)) continue;
    byTime.set(t, p);
  }
  return [...byTime].sort(([a], [b]) => a - b).map(([, p]) => p);
}

export function normalizeTrack(input, id) {
  if (input?.id !== id) throw Error('返回的路径编号与选择不一致');
  const analyses = positions(input.analyses);
  if (!analyses.length) throw Error('路径没有可用定位');
  const last = Date.parse(analyses.at(-1).time);
  const forecasts = input.active
    ? positions(input.forecasts).filter((p) => Date.parse(p.time) > last)
    : [];
  return { ...input, analyses, forecasts };
}

export function atFix(track, index) {
  const p = track.analyses[index];
  if (!p) return null;
  // Never paint the latest issue's predicted track over a historical fix.
  const forecasts = index === track.analyses.length - 1 ? track.forecasts : [];
  const points = [...track.analyses, ...track.forecasts];
  const xs = points.map((v) => v.lon),
    ys = points.map((v) => v.lat);
  let left = Math.min(...xs) - 5,
    right = Math.max(...xs) + 5;
  if (right - left > 180) {
    left = p.lon - 24;
    right = p.lon + 24;
  }
  return { p, forecasts, bounds: [left, Math.min(...ys) - 4, right, Math.max(...ys) + 4] };
}
