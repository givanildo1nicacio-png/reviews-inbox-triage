import { test } from 'node:test';
import assert from 'node:assert/strict';
import { triageReviews, parseRating, MAX_REVIEWS } from '../src/triage.js';

test('PT theme detection: atendimento, demora, preço, limpeza', () => {
  const { rows } = triageReviews({
    reviews: [{
      rating: 2,
      text: 'Atendimento ruim, muita demora na fila, preço caro e limpeza péssima, lugar sujo.',
      replied: false,
    }],
  });
  assert.equal(rows[0].detectedLanguage, 'pt');
  for (const theme of ['service', 'wait_time', 'price', 'cleanliness']) {
    assert.ok(rows[0].themes.includes(theme), `missing theme ${theme}`);
  }
});

test('EN themes: delivery, rude staff, wait', () => {
  const { rows } = triageReviews({
    reviews: [{
      rating: 1,
      text: 'The delivery was late, we were waiting forever and the staff was rude.',
      replied: false,
    }],
  });
  assert.equal(rows[0].detectedLanguage, 'en');
  for (const theme of ['delivery', 'staff', 'wait_time']) {
    assert.ok(rows[0].themes.includes(theme), `missing theme ${theme}`);
  }
});

test('ES themes: servicio, precio, limpieza, espera', () => {
  const { rows } = triageReviews({
    reviews: [{
      rating: 2,
      text: 'Mal servicio, precio muy alto, limpieza mala y mucha espera.',
      replied: false,
    }],
  });
  assert.equal(rows[0].detectedLanguage, 'es');
  for (const theme of ['service', 'price', 'cleanliness', 'wait_time']) {
    assert.ok(rows[0].themes.includes(theme), `missing theme ${theme}`);
  }
});

test('urgency high for 1-star unanswered complaint, low for 5-star praise', () => {
  const { rows } = triageReviews({
    reviews: [
      { rating: 1, text: 'Péssimo! Reclamação formal, quero reembolso, atendimento horrível.', date: '2026-12-12', replied: false },
      { rating: 5, text: 'Excelente atendimento, recomendo muito!', date: '2026-12-12', replied: true },
    ],
  });
  assert.equal(rows[0].priority, 'high');
  assert.ok(rows[0].urgencyScore >= 60);
  assert.equal(rows[1].priority, 'low');
  assert.ok(rows[1].urgencyScore < 30);
});

test('unanswered-negative flag: replied negative is not flagged', () => {
  const { rows, summary } = triageReviews({
    reviews: [
      { rating: 1, text: 'Terrível, nunca mais volto.', replied: false },
      { rating: 1, text: 'Terrível, nunca mais volto.', replied: true },
      { rating: 5, text: 'Excelente, recomendo!', replied: false },
    ],
  });
  assert.equal(rows[0].unansweredNegative, true);
  assert.equal(rows[1].unansweredNegative, false);
  assert.equal(rows[2].unansweredNegative, false);
  assert.equal(summary.unansweredNegativeCount, 1);
});

test('dropAuthorNames default removes author, false keeps it', () => {
  const input = { reviews: [{ rating: 5, text: 'Ótimo atendimento!', author: 'Maria Exemplo', replied: true }] };
  const dropped = triageReviews(input);
  assert.ok(!('author' in dropped.rows[0]));
  assert.ok(!JSON.stringify(dropped.summary).includes('Maria Exemplo'));

  const kept = triageReviews({ ...input, dropAuthorNames: false });
  assert.equal(kept.rows[0].author, 'Maria Exemplo');
});

test('suggested reply language matches detected language', () => {
  const { rows } = triageReviews({
    reviews: [
      { rating: 1, text: 'Atendimento péssimo e muita demora.', replied: false },
      { rating: 1, text: 'Terrible service and a very long wait.', replied: false },
      { rating: 1, text: 'Servicio pésimo y mucha espera.', replied: false },
    ],
  });
  assert.match(rows[0].suggestedReplyDraft, /desculpas/i);
  assert.match(rows[1].suggestedReplyDraft, /sorry/i);
  assert.match(rows[2].suggestedReplyDraft, /disculpas/i);
  assert.ok(rows.every((r) => r.replyDraftRequiresHumanApproval === true));
});

test('CSV parsing: semicolon delimiter with quoted fields and PT headers', () => {
  const csvText = [
    'nota;texto;data;loja;respondido;autor',
    '1;"Atendimento péssimo; muita demora";12/12/2026;Loja Centro;não;Cliente Exemplo',
    '5;"Excelente, recomendo!";11/12/2026;Loja Centro;sim;Outra Cliente',
  ].join('\n');
  const { rows, summary } = triageReviews({ csvText });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].rating, 1);
  assert.match(rows[0].text, /muita demora/);
  assert.equal(rows[0].date, '2026-12-12');
  assert.equal(rows[0].location, 'Loja Centro');
  assert.equal(rows[0].replied, false);
  assert.equal(rows[1].replied, true);
  assert.ok(!('author' in rows[0]));
  assert.equal(summary.chargeableReviews, 2);
});

test('summary counts and answerFirst ordering (highest urgency first)', () => {
  const { summary } = triageReviews({
    reviews: [
      { rating: 5, text: 'Excelente comida, recomendo!', location: 'Loja A', date: '2026-12-12', replied: false },
      { rating: 1, text: 'Péssimo, reclamação e quero reembolso!', location: 'Loja B', date: '2026-12-12', replied: false },
      { rating: 3, text: 'Atendimento ok, preço justo.', location: 'Loja A', date: '2026-12-01', replied: false },
      { rating: 1, text: 'Horrível, nunca mais.', location: 'Loja B', date: '2026-12-12', replied: true },
    ],
  });
  assert.equal(summary.totalReviews, 4);
  assert.equal(summary.countsByRating['1'], 2);
  assert.equal(summary.countsByRating['5'], 1);
  assert.equal(summary.countsByLocation['Loja A'], 2);
  assert.equal(summary.countsByLocation['Loja B'], 2);
  assert.equal(summary.averageRating, 2.5);
  assert.ok(summary.countsByTheme.food >= 1);
  // Only unanswered reviews, most urgent first; replied 1-star excluded.
  assert.equal(summary.answerFirst.length, 3);
  assert.equal(summary.answerFirst[0].index, 1);
  assert.ok(summary.answerFirst[0].urgencyScore >= summary.answerFirst[1].urgencyScore);
  assert.ok(!summary.answerFirst.some((r) => r.index === 3));
});

test('chargeable count equals reviews triaged', () => {
  const { summary } = triageReviews({
    reviews: [
      { rating: 4, text: 'Bom atendimento.', replied: true },
      { rating: 2, text: 'Demora demais.', replied: false },
    ],
    csvText: 'rating,text\n5,Great service and clean store',
  });
  assert.equal(summary.totalReviews, 3);
  assert.equal(summary.chargeableReviews, 3);
  assert.equal(summary.chargeEvent, 'review-triaged');
  assert.equal(summary.pricePer1000ReviewsUsd, 1.5);
});

test('empty input: zero rows, zero chargeable', () => {
  for (const input of [{}, { reviews: [] }, { csvText: '' }, { csvText: 'rating,text' }]) {
    const { rows, summary } = triageReviews(input);
    assert.equal(rows.length, 0);
    assert.equal(summary.totalReviews, 0);
    assert.equal(summary.chargeableReviews, 0);
    assert.equal(summary.averageRating, null);
    assert.deepEqual(summary.answerFirst, []);
  }
});

test('rating parsing variants and buckets', () => {
  assert.equal(parseRating(5), 5);
  assert.equal(parseRating('5'), 5);
  assert.equal(parseRating('5 estrelas'), 5);
  assert.equal(parseRating('4,5'), 4.5);
  assert.equal(parseRating('4.5/5'), 4.5);
  assert.equal(parseRating('★★★★'), 4);
  assert.equal(parseRating('sem nota'), null);
  assert.equal(parseRating(9), null);

  const { rows } = triageReviews({
    reviews: [
      { rating: '1 estrela', text: 'Ruim.' },
      { rating: '3', text: 'Ok.' },
      { rating: '4,5', text: 'Muito bom, recomendo.' },
    ],
  });
  assert.deepEqual(rows.map((r) => r.ratingBucket), ['detractor', 'neutral', 'promoter']);
});

test('input cap: beyond 10,000 is flagged, truncated and not charged', () => {
  const reviews = Array.from({ length: MAX_REVIEWS + 5 }, () => ({
    rating: 5, text: 'Excelente atendimento!', replied: true,
  }));
  const { rows, summary } = triageReviews({ reviews });
  assert.equal(rows.length, MAX_REVIEWS);
  assert.equal(summary.inputCount, MAX_REVIEWS + 5);
  assert.equal(summary.truncated, true);
  assert.equal(summary.chargeableReviews, MAX_REVIEWS);
  assert.ok(summary.warnings.some((w) => w.includes(String(MAX_REVIEWS))));
});
