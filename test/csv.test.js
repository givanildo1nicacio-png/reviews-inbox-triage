import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/csv.js';
import { triageReviews } from '../src/triage.js';

test('comma CSV with quoted commas and escaped quotes', () => {
  const rows = parseCsv('rating,text\n5,"Great, clean, ""best"" store"');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].text, 'Great, clean, "best" store');
});

test('ES header aliases: estrellas, comentario, fecha, unidad, respondido', () => {
  const { rows } = triageReviews({
    csvText: 'estrellas,comentario,fecha,unidad,respondido\n2,"Mal servicio y mucha espera",10/12/2026,Unidad Centro,no',
  });
  assert.equal(rows[0].rating, 2);
  assert.equal(rows[0].date, '2026-12-10');
  assert.equal(rows[0].location, 'Unidad Centro');
  assert.equal(rows[0].replied, false);
  assert.equal(rows[0].detectedLanguage, 'es');
});

test('EN aliases and hasReply boolean', () => {
  const { rows } = triageReviews({
    reviews: [{ rating: '2 stars', text: 'Slow delivery, rude staff', hasReply: true, store: 'Downtown' }],
  });
  assert.equal(rows[0].rating, 2);
  assert.equal(rows[0].replied, true);
  assert.equal(rows[0].location, 'Downtown');
  assert.equal(rows[0].unansweredNegative, false);
});
