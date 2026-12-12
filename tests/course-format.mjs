// Run with node tests/course-format.mjs. Load each export in its own scope,
// as the six COURSE_DATA files intentionally use the same variable name.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const js = new URL('../js/', import.meta.url);
const read = file => readFileSync(new URL(file, js), 'utf8');
const normalizeCourse = new Function(read('course-format.js') + '\nreturn normalizeCourse;')();
const catalog = new Function(read('catalog.js') + '\nreturn CL_CATALOG;')();

function load(file, key) {
  const pair = key.replace('-', '_').toUpperCase();
  const target = pair.split('_')[1];
  const select = name => `typeof ${name}_${pair} !== 'undefined' ? ${name}_${pair} : ${name}_${target}`;
  return new Function(read(file) + `
    return typeof COURSE_DATA !== 'undefined'
      ? [COURSE_DATA.days, []]
      : [${select('COURSE')}, ${select('CONVERSATIONS')}];
  `)();
}

const counts = { courses: 0, days: 0, vocab: 0, phrases: 0, paris: 0, convos: 0, lines: 0 };
const empty = [];
for (const file of readdirSync(js).filter(f => /^course-[a-z]{2}-[a-z]{2}\.js$/.test(f))) {
  const key = file.slice(7, -3);
  const [source, target] = key.split('-');
  const [days, dialogues] = load(file, key);
  const { course, convos } = normalizeCourse(key, days, dialogues);
  assert.equal(catalog.hasCourse(key), course.length > 0, key);
  const checkText = (row, where) => {
    for (const lang of [source, target]) {
      assert.ok(typeof row[lang] === 'string' && row[lang].trim(), `${key} ${where} missing ${lang}`);
    }
  };

  if (!course.length) empty.push(key);
  else {
    counts.courses++;
    assert.equal(course.length, 30, key);
  }
  course.forEach((day, i) => {
    counts.days++;
    const label = `${key} day ${i + 1}`;
    assert.equal(day.day, i + 1, label);
    assert.ok(day.title.trim(), label);
    assert.equal(day.titleNative, days[i].titleNative || days[i].title_native || '', label);
    assert.ok(Array.isArray(day.practice) && day.practice.every(p => p.trim()), label);
    if (typeof days[i].practice === 'string') assert.deepEqual(day.practice, [days[i].practice], label);
    assert.ok(day.vocab.length > 0 && Array.isArray(day.phrases), label);
    for (const field of ['vocab', 'phrases', 'paris']) {
      const rows = day[field] || [];
      assert.equal(rows.length, days[i][field]?.length || 0, label);
      counts[field] += rows.length;
      rows.forEach((row, j) => {
        checkText(row, `day ${day.day} ${field}`);
        const original = days[i][field][j];
        assert.equal(row[target], original[target] ?? original.tgt, label);
        assert.equal(row[source], original[source] ?? original.src, label);
        if (original.pron) assert.equal(row.phonetic, original.pron, label);
      });
    }
  });

  counts.convos += convos.length;
  assert.equal(convos.length, dialogues.length || days.filter(d => d.conversation?.length).length, key);
  if (dialogues.some(d => !d.title)) {
    assert.equal(new Set(convos.map(c => c.title)).size, convos.length, `${key} duplicate scene titles`);
  }
  convos.forEach((c, i) => {
    const label = `${key} dialogue ${i + 1}`;
    assert.ok(c.title.trim() && typeof c.scene === 'string', label);
    assert.ok(c.lines.length, label);
    if (dialogues.length) assert.equal(c.lines.length, dialogues[i].lines.length, label);
    c.lines.forEach((line, j) => {
      counts.lines++;
      checkText(line, label);
      assert.ok(['you', 'them'].includes(line.who), label);
      if (!dialogues.length) return;
      const original = dialogues[i].lines[j];
      assert.equal(line[target], original[target] ?? original.target ?? original.fr, label);
      assert.equal(line[source], original[source] ?? original.source ?? original.en, label);
      if (original.speaker === 'You' || original.who === 'you') assert.equal(line.who, 'you', label);
    });
  });
  if (key === 'en-fr') {
    assert.deepEqual(course, days);
    assert.deepEqual(convos, dialogues);
  }
}
assert.equal(counts.courses, 277);
assert.equal(Object.values(catalog.courses).flat().length, counts.courses);
assert.deepEqual(empty.sort(), 'en-sw es-sw fr-sw pl-th pl-vi sw-de sw-en sw-es sw-fr th-pl tr-pl vi-pl'.split(' '));

assert.deepEqual(empty, catalog.dialoguesOnly);
const labels = new Function(read('translator-labels.js') + '\nreturn TRANSLATOR_LABELS;')();
assert.deepEqual(Object.keys(labels).sort(), [...catalog.languages].sort());
for (const lang of catalog.languages) {
  assert.deepEqual(Object.keys(labels[lang]).sort(), Object.keys(labels.en).sort(), lang);
  assert.ok(Object.values(labels[lang]).every(s => s.trim()), lang);
}

// Future embedded dialogues and target-only strings must retain their text.
const testDay = {
  title: 'Greetings',
  phrases: ['Bonjour'],
  conversation: [{ speaker: 'You', src: 'Hello', tgt: 'Bonjour', pron: 'bohn-zhoor' }]
};
const embedded = normalizeCourse('en-fr', [testDay], []);
assert.deepEqual(embedded.course[0].phrases, [{ fr: 'Bonjour', en: '' }]);
const line = embedded.convos[0].lines[0];
assert.deepEqual([line.who, line.fr, line.en, line.phonetic], ['you', 'Bonjour', 'Hello', 'bohn-zhoor']);
console.log('Verified normalized language pairs', counts, 'Syllabus only:', empty.length);
