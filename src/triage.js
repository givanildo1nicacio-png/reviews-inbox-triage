// Pure triage logic: no network, no login, no scraping, no LLM.
// Sentiment/themes are transparent keyword rules combined with the rating
// (rule-based, not AI). Suggested replies are DRAFTS for human approval:
// this code never posts anything and never creates reviews.

import { parseCsv } from './csv.js';
import {
  normalizeText,
  detectThemes,
  sentimentKeywordScore,
  detectLanguage,
} from './themes.js';

export const MAX_REVIEWS = 10000;
export const CHARGE_EVENT = 'review-triaged';
export const PRICE_PER_1000_USD = 1.5;

const FIELD_ALIASES = {
  rating: ['rating', 'nota', 'estrellas', 'stars', 'calificacion', 'score', 'pontuacao', 'avaliacaoNota'],
  text: ['text', 'texto', 'comentario', 'review', 'reviewText', 'avaliacao', 'opinion', 'opiniao'],
  date: ['date', 'data', 'fecha', 'createdAt', 'created_at', 'criadoEm'],
  location: ['location', 'local', 'loja', 'unidad', 'unit', 'store', 'sucursal', 'filial'],
  replied: ['replied', 'respondido', 'respondida', 'hasReply', 'has_reply', 'resposta', 'answered', 'reply'],
  author: ['author', 'autor', 'nome', 'name', 'nombre', 'cliente', 'customer'],
};

function pickField(obj, aliases) {
  if (!obj || typeof obj !== 'object') return undefined;
  const byNormalized = new Map();
  for (const [key, value] of Object.entries(obj)) {
    byNormalized.set(normalizeText(key).replace(/[^a-z0-9]/g, ''), value);
  }
  for (const alias of aliases) {
    const value = byNormalized.get(normalizeText(alias).replace(/[^a-z0-9]/g, ''));
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

// Accepts 5, "5", "5 estrelas", "4,5", "4.5/5", "★★★★". Returns 1-5 or null.
export function parseRating(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') {
    return value >= 1 && value <= 5 ? value : null;
  }
  const str = String(value).trim();
  const stars = (str.match(/★/g) || []).length;
  if (stars >= 1 && stars <= 5 && !/\d/.test(str)) return stars;
  const match = str.replace(',', '.').match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return num >= 1 && num <= 5 ? num : null;
}

export function ratingBucket(rating) {
  if (rating === null || rating === undefined) return 'unknown';
  if (rating <= 2) return 'detractor';
  if (rating >= 4) return 'promoter';
  return 'neutral';
}

export function parseBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null) return false;
  if (typeof value === 'number') return value !== 0;
  const normalized = normalizeText(value).trim();
  if (['', 'false', 'nao', 'no', '0', 'n', 'sem resposta', 'sin respuesta', 'unanswered'].includes(normalized)) {
    return false;
  }
  // "true/sim/yes/si/1/respondido" and any actual reply text count as replied.
  return true;
}

// Normalizes parseable dates to ISO (YYYY-MM-DD). Accepts ISO, DD/MM/YYYY
// (PT/ES convention) and MM/DD/YYYY only when the first part cannot be a day.
export function parseDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const str = String(value).trim();
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const slash = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (slash) {
    let [, a, b, year] = slash;
    a = Number(a); b = Number(b);
    // a>12 => a is the day. b>12 => a is the month. Otherwise DD/MM (PT/ES).
    const day = a > 12 || b <= 12 ? a : b;
    const month = a > 12 || b <= 12 ? b : a;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return null;
}

const THEME_LABELS = {
  pt: {
    service: 'o atendimento', delivery: 'a entrega', price: 'o preço',
    cleanliness: 'a limpeza', wait_time: 'o tempo de espera',
    quality: 'a qualidade', staff: 'nossa equipe', food: 'a comida',
    location_parking: 'a localização/estacionamento',
  },
  en: {
    service: 'the service', delivery: 'the delivery', price: 'the price',
    cleanliness: 'the cleanliness', wait_time: 'the wait time',
    quality: 'the quality', staff: 'our staff', food: 'the food',
    location_parking: 'the location/parking',
  },
  es: {
    service: 'el servicio', delivery: 'la entrega', price: 'el precio',
    cleanliness: 'la limpieza', wait_time: 'el tiempo de espera',
    quality: 'la calidad', staff: 'nuestro equipo', food: 'la comida',
    location_parking: 'la ubicación/estacionamiento',
  },
};

export function suggestedReplyDraft({ language, sentiment, themes }) {
  const themeLabel = themes.length ? THEME_LABELS[language][themes[0]] : null;
  const templates = {
    pt: {
      positive: themeLabel
        ? `Obrigado pela avaliação! Ficamos muito felizes que você gostou de ${themeLabel}. Esperamos você novamente em breve!`
        : 'Obrigado pela avaliação! Ficamos muito felizes com o seu retorno. Esperamos você novamente em breve!',
      neutral: themeLabel
        ? `Obrigado pelo retorno. Vamos olhar com atenção para ${themeLabel} para melhorar sua próxima experiência.`
        : 'Obrigado pelo retorno. Vamos usar sua avaliação para melhorar cada vez mais.',
      negative: themeLabel
        ? `Pedimos desculpas pela experiência com ${themeLabel}. Isso não é o padrão que buscamos. Pode nos chamar no privado para resolvermos o seu caso?`
        : 'Pedimos desculpas pela experiência. Isso não é o padrão que buscamos. Pode nos chamar no privado para resolvermos o seu caso?',
    },
    en: {
      positive: themeLabel
        ? `Thank you for the review! We are very glad you liked ${themeLabel}. We hope to see you again soon!`
        : 'Thank you for the review! We are very glad to hear your feedback. We hope to see you again soon!',
      neutral: themeLabel
        ? `Thank you for the feedback. We will take a close look at ${themeLabel} to improve your next experience.`
        : 'Thank you for the feedback. We will use your review to keep improving.',
      negative: themeLabel
        ? `We are sorry about your experience with ${themeLabel}. This is not the standard we aim for. Could you message us privately so we can make it right?`
        : 'We are sorry about your experience. This is not the standard we aim for. Could you message us privately so we can make it right?',
    },
    es: {
      positive: themeLabel
        ? `¡Gracias por tu evaluación! Nos alegra mucho que te haya gustado ${themeLabel}. ¡Esperamos verte de nuevo pronto!`
        : '¡Gracias por tu evaluación! Nos alegra mucho tu comentario. ¡Esperamos verte de nuevo pronto!',
      neutral: themeLabel
        ? `Gracias por tu comentario. Vamos a revisar con atención ${themeLabel} para mejorar tu próxima experiencia.`
        : 'Gracias por tu comentario. Usaremos tu evaluación para seguir mejorando.',
      negative: themeLabel
        ? `Pedimos disculpas por tu experiencia con ${themeLabel}. Este no es el estándar que buscamos. ¿Podrías escribirnos por privado para resolver tu caso?`
        : 'Pedimos disculpas por tu experiencia. Este no es el estándar que buscamos. ¿Podrías escribirnos por privado para resolver tu caso?',
    },
  };
  return templates[language][sentiment];
}

function urgencyFor({ rating, sentiment, urgentHits, replied, date, maxDate }) {
  let score = 0;
  if (rating === null) score += 10;
  else if (rating <= 1) score += 45;
  else if (rating <= 2) score += 35;
  else if (rating < 4) score += 15;
  else if (rating < 5) score += 5;

  if (sentiment === 'negative') score += 20;
  else if (sentiment === 'neutral') score += 5;

  score += Math.min(urgentHits * 10, 25);

  if (!replied) {
    score += (rating !== null && rating <= 3) || sentiment === 'negative' ? 15 : 5;
  }

  // Recency is relative to the newest review in the batch (deterministic,
  // no dependence on the run date).
  if (date && maxDate) {
    const ageDays = (Date.parse(maxDate) - Date.parse(date)) / 86400000;
    if (ageDays <= 7) score += 10;
    else if (ageDays <= 30) score += 5;
  }
  return Math.min(100, score);
}

export function collectReviews(input = {}) {
  const reviews = [];
  if (Array.isArray(input.reviews)) reviews.push(...input.reviews);
  const csvText = input.csvText ?? input.csv;
  if (typeof csvText === 'string' && csvText.trim()) reviews.push(...parseCsv(csvText));
  return reviews;
}

export function triageReviews(input = {}) {
  const dropAuthorNames = input.dropAuthorNames !== false; // default true
  const languageOption = ['pt', 'en', 'es'].includes(input.language) ? input.language : 'auto';

  const all = collectReviews(input);
  const inputCount = all.length;
  const truncated = inputCount > MAX_REVIEWS;
  const batch = truncated ? all.slice(0, MAX_REVIEWS) : all;

  const normalized = batch.map((item, index) => {
    const obj = typeof item === 'string' ? { text: item } : (item ?? {});
    const text = String(pickField(obj, FIELD_ALIASES.text) ?? '');
    return {
      index,
      rating: parseRating(pickField(obj, FIELD_ALIASES.rating)),
      text,
      date: parseDate(pickField(obj, FIELD_ALIASES.date)),
      location: pickField(obj, FIELD_ALIASES.location) != null
        ? String(pickField(obj, FIELD_ALIASES.location))
        : null,
      replied: parseBoolean(pickField(obj, FIELD_ALIASES.replied)),
      author: pickField(obj, FIELD_ALIASES.author) != null
        ? String(pickField(obj, FIELD_ALIASES.author))
        : null,
    };
  });

  const dates = normalized.map((r) => r.date).filter(Boolean).sort();
  const maxDate = dates.length ? dates[dates.length - 1] : null;

  const rows = normalized.map((review) => {
    const detectedLanguage = languageOption === 'auto'
      ? detectLanguage(review.text)
      : languageOption;
    const themes = detectThemes(review.text);
    const { positiveHits, negativeHits, urgentHits } = sentimentKeywordScore(review.text);
    const ratingSignal = review.rating === null ? 0 : review.rating >= 4 ? 2 : review.rating <= 2 ? -2 : 0;
    const sentimentScore = positiveHits - negativeHits + ratingSignal;
    const sentiment = sentimentScore >= 1 ? 'positive' : sentimentScore <= -1 ? 'negative' : 'neutral';
    const urgencyScore = urgencyFor({
      rating: review.rating, sentiment, urgentHits,
      replied: review.replied, date: review.date, maxDate,
    });
    const priority = urgencyScore >= 60 ? 'high' : urgencyScore >= 30 ? 'medium' : 'low';
    const unansweredNegative = !review.replied
      && ((review.rating !== null && review.rating <= 2) || sentiment === 'negative');

    const row = {
      index: review.index,
      rating: review.rating,
      ratingBucket: ratingBucket(review.rating),
      sentiment,
      sentimentScore,
      sentimentMethod: 'rule-based keywords + rating (not AI)',
      detectedLanguage,
      themes,
      urgencyScore,
      priority,
      replied: review.replied,
      unansweredNegative,
      date: review.date,
      location: review.location,
      text: review.text,
      suggestedReplyDraft: suggestedReplyDraft({ language: detectedLanguage, sentiment, themes }),
      replyDraftRequiresHumanApproval: true,
    };
    if (!dropAuthorNames) row.author = review.author;
    return row;
  });

  const countsByRating = {};
  const countsBySentiment = { positive: 0, neutral: 0, negative: 0 };
  const countsByTheme = {};
  const countsByLocation = {};
  let ratingSum = 0;
  let ratingCount = 0;
  for (const row of rows) {
    const ratingKey = row.rating === null ? 'unknown' : String(row.rating);
    countsByRating[ratingKey] = (countsByRating[ratingKey] ?? 0) + 1;
    countsBySentiment[row.sentiment] += 1;
    for (const theme of row.themes) countsByTheme[theme] = (countsByTheme[theme] ?? 0) + 1;
    const locationKey = row.location ?? 'unknown';
    countsByLocation[locationKey] = (countsByLocation[locationKey] ?? 0) + 1;
    if (row.rating !== null) { ratingSum += row.rating; ratingCount += 1; }
  }

  const answerFirst = rows
    .filter((row) => !row.replied)
    .sort((a, b) => b.urgencyScore - a.urgencyScore
      || String(b.date ?? '').localeCompare(String(a.date ?? ''))
      || a.index - b.index)
    .slice(0, 10)
    .map((row) => ({
      index: row.index,
      location: row.location,
      rating: row.rating,
      sentiment: row.sentiment,
      themes: row.themes,
      urgencyScore: row.urgencyScore,
      priority: row.priority,
      unansweredNegative: row.unansweredNegative,
      date: row.date,
    }));

  const warnings = [];
  if (truncated) {
    warnings.push(
      `Input had ${inputCount} reviews, above the ${MAX_REVIEWS} cap: only the first ${MAX_REVIEWS} were triaged (and charged). Split larger batches into multiple runs.`,
    );
  }
  if (inputCount === 0) warnings.push('No reviews found in "reviews" or "csvText": nothing triaged, nothing charged.');

  const summary = {
    totalReviews: rows.length,
    inputCount,
    truncated,
    maxReviewsPerRun: MAX_REVIEWS,
    averageRating: ratingCount ? Math.round((ratingSum / ratingCount) * 100) / 100 : null,
    countsByRating,
    countsBySentiment,
    countsByTheme,
    countsByLocation,
    unansweredNegativeCount: rows.filter((r) => r.unansweredNegative).length,
    answerFirst,
    chargeableReviews: rows.length,
    chargeEvent: CHARGE_EVENT,
    pricePer1000ReviewsUsd: PRICE_PER_1000_USD,
    method: 'Rule-based keyword themes/sentiment combined with rating (not AI). Suggested replies are drafts for human approval; nothing is auto-posted.',
    dropAuthorNames,
    warnings,
  };

  return { rows, summary };
}
