// Exercise the actual first read in each event, independent of live providers.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { overview } from '../ui/disaster-analysis.js';
import { caseLesson } from '../ui/case-lessons.js';
import { disasterField, disasterProfile, disasterPoint } from '../server/disaster-atlas.cjs';
import { byId } from '../server/weather.cjs';
import archive from '../assets/data/disasters.json' with { type: 'json' };

let fields = 0;
for (const event of archive.events) {
  const number = event.id;
  const file = new URL('../assets/cases/disasters/' + number + '.json.gz', import.meta.url);
  const bundle = JSON.parse(gunzipSync(await readFile(file)));
  const source = event.source || archive.years[event.year].source;
  const page = overview(event, bundle, byId.get(event.map.place), source);
  const lesson = caseLesson({ ...page, event });
  assert.ok(lesson.steps.length, number + ' has no guided analysis');
  assert.equal(page.defaults.length, 4, number + ' lacks a comparison preset');
  const at = Date.parse(bundle.focus);
  const sameTime = (item) =>
    assert.equal(Date.parse(item.valid), at, number + ' mismatched valid time');
  for (const layer of page.defaults) {
    const field = await disasterField(number, layer, bundle.focus, page.point);
    sameTime(field);
    assert.ok(field.layer === layer || field.autoRole === layer, number + ' mismatched ' + layer);
    assert.ok(field.values.some(Number.isFinite), number + ' has no readings for ' + layer);
    fields++;
  }
  const reading = await disasterPoint(number, bundle.focus, page.point);
  sameTime(reading);
  assert.ok(reading.reading, number + ' missing reference point');
  sameTime(await disasterProfile(number, bundle.focus, page.point, false));
}
console.log(
  'Checked %d archived events, %d fields, reference readings and profiles.',
  archive.events.length,
  fields
);
