import { get } from './base.js';
import { hourAt, outlookAt, freshStation, withinStationRange } from '../shared/outlook.mjs';

const MINUTE = 60_000;
export function pointQuery(place, match) {
  const query = new URLSearchParams({ id: place[0] });
  // Send only IDs. A precise device position and distances never leave the device.
  if (match) {
    const national = withinStationRange(match.national?.km) ? match.national.id : 'none';
    query.set('national', national);
    query.set(
      'airports',
      match.airports
        .filter((s) => withinStationRange(s.km))
        .map((s) => s.id)
        .join(',')
    );
  }
  return query;
}

export function stationFor(report, match, now = Date.now()) {
  const station = report?.station;
  if (!freshStation(station, now)) return null;
  const ref =
    station.kind === 'aviation' ? match?.airports.find((s) => s.id === station.id) : match?.national;
  if (match && ref?.id !== station.id) return null;
  if (station.kind !== 'aviation' && report.closest && report.closest.id !== station.id) return null;
  const km = ref?.km ?? station.km;
  if (!withinStationRange(km)) return null;
  return {
    ...station,
    km,
    offline: Boolean(report.offline || station.offline),
    cma: freshStation(station.cma, now) ? station.cma : null,
  };
}

const channel = () => ({ value: null, error: '', next: 0, job: null });

// One owner per selected place. Pages subscribe and detach without discarding
// successful reads or duplicating in-flight requests. Changing place disposes it.
export function weatherSession(place, match, { read = get, now = Date.now } = {}) {
  const query = pointQuery(place, match);
  // An explicitly opened city product may refer to a distant site.
  // Keep that reference separate from the local temperature request.
  const cityQuery = new URLSearchParams(query);
  if (match?.national) cityQuery.set('national', match.national.id);
  const forecast = channel(),
    observations = channel();
  const controller = new AbortController();
  const subscribers = new Set();
  let timer,
    disposed = false;
  const visible = () => typeof document === 'undefined' || !document.hidden;
  function snapshot() {
    const at = now();
    if (forecast.value && forecast.value.hour !== hourAt(at)) {
      try {
        forecast.value = outlookAt(forecast.value, at);
      } catch {
        forecast.value = null;
        forecast.error = '缓存预报已经过期';
      }
    }
    const station = stationFor(observations.value, match, at);
    return {
      data: forecast.value,
      station,
      report: observations.value,
      error: forecast.error,
      stationError: observations.error,
      updating: Boolean(forecast.job || observations.job),
      stationPending: Boolean(observations.job),
      forecastPending: Boolean(forecast.job),
    };
  }
  function notify() {
    if (!subscribers.size || disposed) return;
    const state = snapshot();
    for (const draw of subscribers) draw(state);
  }
  function schedule() {
    clearTimeout(timer);
    if (!subscribers.size || disposed || !visible()) return;
    const at = now();
    const stamp = Date.parse(observations.value?.station?.time);
    const expiry = stamp + 3 * 3_600_000 + 1;
    const due = Math.min(
      hourAt(at) + 3_600_000,
      expiry > at ? expiry : Infinity,
      ...[forecast, observations].map((c) => (c.job ? Infinity : c.next))
    );
    timer = setTimeout(resume, Math.max(100, Math.min(due - at, 5 * MINUTE)));
  }
  function request(target, url, store) {
    if (target.job) return target.job;
    target.job = Promise.resolve()
      .then(() => read(url, controller.signal))
      .then((result) => {
        if (disposed) return;
        const { value, next } = store(result);
        target.value = value;
        target.next = next;
        target.error = '';
      })
      .catch((error) => {
        if (disposed) return;
        target.error = error.message || '更新失败';
        target.next = now() + 3 * MINUTE;
        // An offline copy can remain useful, but is never promoted to a live report.
        if (target.value) target.value = { ...target.value, offline: true };
      })
      .finally(() => {
        target.job = null;
        if (!disposed) {
          notify();
          schedule();
        }
      });
    return target.job;
  }
  function refresh(force = false) {
    if (disposed) return Promise.resolve();
    const at = now(),
      jobs = [];
    if (force || forecast.next <= at || (forecast.value && forecast.value.hour !== hourAt(at))) {
      jobs.push(
        request(forecast, '/api/forecast?id=' + place[0], (raw) => {
          if ((raw.place && raw.place[0] !== place[0]) || !Number.isFinite(Date.parse(raw.issued)))
            throw Error('预报地点或发布时间不符');
          const value = outlookAt(raw, now());
          const interval = Math.max(5 * MINUTE, Math.min(90 * MINUTE, (value.expiresAt || 0) - now()));
          return { value, next: now() + interval + 1000 };
        })
      );
    }
    if (force || observations.next <= at) {
      jobs.push(
        request(observations, '/api/station?' + query, (value) => {
          if (!value || !Object.hasOwn(value, 'station')) throw Error('站报格式异常');
          if (value.station && !stationFor(value, match, now()))
            return { value: { ...value, station: null }, next: now() + 3 * MINUTE };
          return { value, next: now() + 5 * MINUTE };
        })
      );
    }
    notify();
    schedule();
    return Promise.all(jobs);
  }
  function resume() {
    if (visible()) void refresh();
    else clearTimeout(timer);
  }
  function watch(ctx, draw) {
    subscribers.add(draw);
    document.addEventListener('visibilitychange', resume, { signal: ctx.signal });
    window.addEventListener('pageshow', resume, { signal: ctx.signal });
    window.addEventListener(
      'online',
      () => {
        if (visible()) void refresh(true);
      },
      { signal: ctx.signal }
    );
    ctx.onClose(() => {
      subscribers.delete(draw);
      schedule();
    });
    return refresh();
  }
  function dispose() {
    disposed = true;
    controller.abort();
    clearTimeout(timer);
    subscribers.clear();
  }
  return { cityQuery, match, place, snapshot, refresh, watch, dispose };
}
