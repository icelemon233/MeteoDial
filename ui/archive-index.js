import { get } from './base.js';

let archive;
export function loadArchive() {
  return (archive ||= get('/assets/data/disasters.json').catch((error) => {
    archive = null;
    throw error;
  }));
}
// The archive is local. Build a searchable record once, then filter the
// supplied year order without re-reading all titles and chapter records.
export function termsFor(value) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(20\d{2})\s*年?/g, ' $1 ')
    .replace(/[，。、/·\-]+/g, ' ')
    .replace(/(暴雨|洪涝|冻雨|冰冻|寒灾|寒潮|台风|沙尘|高温|干旱|降雪|暴雪|内涝|大雾)/g, ' $1 ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (word === '寒灾' ? '低温' : word));
}

export function createArchiveIndex(events, byId, catalog) {
  const chapters = new Map(catalog.map((c) => [c.id, c.title]));
  const records = events.map((event) => {
    const place = byId.get(event.map.place);
    const text = [
      event.year,
      event.title,
      event.fact,
      event.kind,
      ...(place?.slice(1, 4) || []),
      ...(event.chapters || []).map((key) => chapters.get(key)),
    ]
      .join(' ')
      .normalize('NFKC')
      .toLowerCase();
    return { event, text };
  });
  return ({ query = '', year = '', kind = '', topics = false }) => {
    const terms = termsFor(query);
    const groups = new Map();
    let count = 0;
    for (const { event, text } of records) {
      if (year && event.year !== Number(year)) continue;
      if (kind && event.kind !== kind) continue;
      if (topics && !event.chapters?.length) continue;
      if (!terms.every((word) => text.includes(word))) continue;
      if (!groups.has(event.year)) groups.set(event.year, []);
      groups.get(event.year).push(event);
      count++;
    }
    return { count, groups };
  };
}

// Pick only a real chapter linked to an archived event. The distance is
// between public representative points, not the device coordinate.
export function closestChapter(events, catalog, place) {
  const owners = new Map(events.flatMap((e) => (e.chapters || []).map((id) => [id, e.id])));
  const radians = Math.PI / 180;
  let closest,
    best = Infinity;
  for (const chapter of catalog) {
    if (!owners.has(chapter.id) || !Array.isArray(chapter.point)) continue;
    const [lon, lat] = chapter.point;
    const chord =
      Math.sin(((lat - place[4]) * radians) / 2) ** 2 +
      Math.cos(lat * radians) *
        Math.cos(place[4] * radians) *
        Math.sin(((lon - place[5]) * radians) / 2) ** 2;
    if (Number.isFinite(chord) && chord < best) {
      best = chord;
      closest = { chapter, event: owners.get(chapter.id) };
    }
  }
  return closest;
}
