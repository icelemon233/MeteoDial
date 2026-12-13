// Re-slice the same forecast on the server and in a long-lived tray window.
// All row times are instants. Only grouping and day labels use the Beijing date.
export const HOUR = 3_600_000;
export const STATION_RADIUS_KM = 100;
export const withinStationRange = (km) => Number.isFinite(km) && km >= 0 && km <= STATION_RADIUS_KM;
export const hourAt = (now) => Math.floor(now / HOUR) * HOUR;
export function beijingDay(value) {
  return new Date(new Date(value).getTime() + 8 * HOUR).toISOString().slice(0, 10);
}

export function orderedRows(rows) {
  const unique = new Map();
  for (const row of rows) {
    const time = Date.parse(row?.time);
    if (!Number.isFinite(time) || !Number.isFinite(row.temp)) continue;
    if (!unique.has(time) || (row.interval || Infinity) <= (unique.get(time).interval || Infinity))
      unique.set(time, row);
  }
  return [...unique.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
}

export function daysFrom(series, startDate) {
  const groups = new Map();
  for (const row of orderedRows(series)) {
    const key = beijingDay(row.time);
    if (key < startDate) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups].slice(0, 10).map(([date, rows]) => {
    const end = Date.parse(date + 'T00:00:00+08:00') + 24 * HOUR;
    const temps = rows.flatMap((r) =>
      (Date.parse(r.time) + 6 * HOUR <= end ? [r.temp, r.lo, r.hi] : [r.temp]).filter(Number.isFinite)
    );
    let rainHours = 0,
      total = 0;
    // Do not add a six-hour accumulation to overlapping hourly measurements.
    // Never prorate a missing or cross-midnight window.
    const occupied = new Set();
    for (const period of [1, 6]) {
      for (const row of rows) {
        if (row.interval !== period || !Number.isFinite(row.rain) || row.rain < 0) continue;
        const at = Date.parse(row.time);
        if (at + period * HOUR > end) continue;
        const hours = Array.from({ length: period }, (_, i) => hourAt(at + i * HOUR));
        if (hours.some((t) => occupied.has(t))) continue;
        for (const t of hours) occupied.add(t);
        rainHours += period;
        total += row.rain;
      }
    }
    const winds = rows.map((r) => r.wind).filter(Number.isFinite);
    const notable = rows
      .filter((r) => r.code)
      .sort(
        (a, b) =>
          (b.rain || 0) / (b.interval || 1) - (a.rain || 0) / (a.interval || 1) ||
          Math.abs(Date.parse(a.time) - (end - 12 * HOUR)) -
            Math.abs(Date.parse(b.time) - (end - 12 * HOUR))
      )[0];
    return {
      date,
      low: Math.min(...temps),
      high: Math.max(...temps),
      wind: winds.length ? Math.max(...winds) : null,
      rainHours,
      rain: rainHours ? Math.round(total * 10) / 10 : null,
      partial: rainHours < 24,
      condition: notable?.condition ?? '暂无',
      code: notable?.code,
      rows,
    };
  });
}

export function outlookAt(value, now = Date.now()) {
  const all = orderedRows(
    value.series ?? [...(value.daily || []).flatMap((day) => day.rows || []), ...(value.hourly || [])]
  );
  const hour = hourAt(now);
  const active = all.filter((r) => Date.parse(r.time) >= hour);
  if (!active.length) throw Error('现有预报已经过期');
  // A missing current hour is not the next forecast period.
  return {
    ...value,
    series: undefined,
    hour,
    current: Date.parse(active[0].time) === hour ? active[0] : null,
    hourly: active.filter((r) => Date.parse(r.time) < hour + 48 * HOUR),
    daily: daysFrom(all, beijingDay(now)),
  };
}

export function isNight(row) {
  if (row?.code?.endsWith('_night')) return true;
  if (row?.code?.endsWith('_day')) return false;
  const h = new Date(Date.parse(row?.time) + 8 * HOUR).getUTCHours();
  return h < 6 || h >= 18;
}

export function freshStation(row, now = Date.now()) {
  const age = now - Date.parse(row?.time);
  return Number.isFinite(row?.temp) && age >= 0 && age <= 3 * HOUR;
}
