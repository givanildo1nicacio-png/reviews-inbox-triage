// Transparent keyword dictionaries (PT/EN/ES). Matching is accent-insensitive
// substring/stem matching on normalized text. This is rule-based triage,
// NOT AI sentiment analysis — see README "Honest limits".

export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export const THEME_KEYWORDS = {
  service: [
    'atendimento', 'atendido', 'atendida', 'suporte', 'service', 'customer service',
    'support', 'servicio', 'atencion', 'atendido', 'atendida', 'soporte',
  ],
  delivery: [
    'entrega', 'entregador', 'entregou', 'delivery', 'delivered', 'shipping',
    'courier', 'envio', 'enviaron', 'reparto', 'entregaron',
  ],
  price: [
    'preco', 'caro', 'barato', 'custo', 'price', 'expensive', 'cheap', 'overpriced',
    'precio', 'costoso', 'barato', 'costo', 'cobrado', 'cobraram',
  ],
  cleanliness: [
    'limpeza', 'limpo', 'limpa', 'sujo', 'suja', 'higiene', 'clean', 'dirty',
    'cleanliness', 'hygiene', 'limpieza', 'limpio', 'limpia', 'sucio', 'sucia',
  ],
  wait_time: [
    'espera', 'esperando', 'demora', 'demorou', 'fila', 'lento', 'wait', 'waiting',
    'waited', 'slow', 'queue', 'espera', 'esperando', 'tardanza', 'tardo', 'tardaron',
    'lento', 'cola',
  ],
  quality: [
    'qualidade', 'defeito', 'quebrado', 'quebrou', 'quality', 'defect', 'broken',
    'calidad', 'defecto', 'roto', 'rompio', 'danificado', 'damaged', 'danado',
  ],
  staff: [
    'equipe', 'funcionario', 'funcionaria', 'atendente', 'mal-educado', 'grosseiro',
    'staff', 'employee', 'rude', 'equipo', 'empleado', 'empleada', 'grosero',
    'grosera', 'mesero', 'garcom', 'waiter', 'camarero',
  ],
  food: [
    'comida', 'sabor', 'saboroso', 'prato', 'refeicao', 'food', 'tasty', 'dish',
    'meal', 'delicioso', 'deliciosa', 'plato', 'sabor', 'sabroso',
  ],
  location_parking: [
    'estacionamento', 'localizacao', 'endereco', 'parking', 'location', 'address',
    'estacionamiento', 'aparcamiento', 'ubicacion', 'direccion', 'vaga',
  ],
};

export const POSITIVE_KEYWORDS = [
  // PT
  'otimo', 'excelente', 'perfeito', 'maravilhoso', 'recomendo', 'adorei', 'amei',
  'muito bom', 'muito boa', 'parabens', 'satisfeito', 'satisfeita', 'feliz',
  // EN
  'excellent', 'amazing', 'perfect', 'great', 'wonderful', 'recommend', 'loved',
  'fantastic', 'happy', 'satisfied', 'best', 'awesome', 'delicious',
  // ES
  'excelente', 'perfecto', 'maravilloso', 'recomiendo', 'encanto', 'muy bueno',
  'muy buena', 'feliz', 'satisfecho', 'satisfecha', 'delicioso', 'genial',
];

export const NEGATIVE_KEYWORDS = [
  // PT
  'pessimo', 'horrivel', 'terrivel', 'ruim', 'decepcionado', 'decepcionada',
  'insatisfeito', 'insatisfeita', 'reclamacao', 'problema', 'nunca mais',
  'vergonha', 'absurdo', 'decepcao',
  // EN
  'terrible', 'horrible', 'awful', 'worst', 'disappointed', 'complaint',
  'problem', 'never again', 'unacceptable', 'bad', 'poor', 'disgusting',
  // ES
  'pesimo', 'horrible', 'terrible', 'malo', 'mala', 'decepcionado', 'decepcionada',
  'insatisfecho', 'queja', 'problema', 'nunca mas', 'verguenza', 'decepcion',
];

// Words that raise urgency regardless of rating (complaint / refund /
// health / legal), PT/EN/ES.
export const URGENT_KEYWORDS = [
  'reclamacao', 'reembolso', 'estorno', 'saude', 'doente', 'intoxicacao',
  'advogado', 'processo', 'justica', 'procon', 'fraude', 'golpe',
  'complaint', 'refund', 'chargeback', 'sick', 'ill', 'food poisoning',
  'lawyer', 'lawsuit', 'legal', 'fraud', 'scam', 'health',
  'queja', 'reembolso', 'salud', 'enfermo', 'enferma', 'intoxicacion',
  'abogado', 'demanda', 'legal', 'fraude', 'estafa',
];

const LANGUAGE_MARKERS = {
  pt: [
    'muito', 'nao', 'obrigado', 'obrigada', 'atendimento', 'entrega', 'preco',
    'limpeza', 'espera', 'demora', 'equipe', 'comida', 'loja', 'foi', 'para',
    'com', 'uma', 'estava', 'demorou', 'otimo', 'pessimo', 'funcionarios',
  ],
  en: [
    'the', 'and', 'was', 'very', 'service', 'delivery', 'price', 'clean',
    'waiting', 'staff', 'food', 'store', 'rude', 'great', 'terrible', 'never',
    'again', 'thank', 'thanks', 'with', 'this', 'that',
  ],
  es: [
    'muy', 'gracias', 'servicio', 'precio', 'limpieza', 'espera', 'equipo',
    'comida', 'tienda', 'fue', 'para', 'con', 'una', 'estaba', 'tardo',
    'excelente', 'pesimo', 'empleados', 'atencion', 'nunca', 'mas',
  ],
};

function countHits(normalized, keywords) {
  let hits = 0;
  for (const keyword of keywords) {
    if (normalized.includes(normalizeText(keyword))) hits += 1;
  }
  return hits;
}

export function detectThemes(text) {
  const normalized = normalizeText(text);
  const themes = [];
  for (const [theme, keywords] of Object.entries(THEME_KEYWORDS)) {
    if (countHits(normalized, keywords) > 0) themes.push(theme);
  }
  return themes;
}

export function sentimentKeywordScore(text) {
  const normalized = normalizeText(text);
  return {
    positiveHits: countHits(normalized, POSITIVE_KEYWORDS),
    negativeHits: countHits(normalized, NEGATIVE_KEYWORDS),
    urgentHits: countHits(normalized, URGENT_KEYWORDS),
  };
}

export function detectLanguage(text) {
  const normalized = ` ${normalizeText(text)} `;
  let best = 'en';
  let bestScore = -1;
  for (const [lang, markers] of Object.entries(LANGUAGE_MARKERS)) {
    let score = 0;
    for (const marker of markers) {
      if (normalized.includes(` ${normalizeText(marker)} `) || normalized.includes(normalizeText(marker))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      best = lang;
      bestScore = score;
    }
  }
  return best;
}
