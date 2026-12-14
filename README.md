# Reviews Inbox Triage PT EN ES

Turn a pile of customer reviews you already have into an **answer-first worklist**: which reviews are urgent, which negative reviews are still unanswered, what people complain/praise about (service, delivery, price, cleanliness, wait time, quality, staff, food, location/parking), and a **reply draft** for each review in Portuguese, English or Spanish.

**No scraping, no login, no paid APIs, no LLM.** You paste reviews you already have (array or CSV). The Actor **never auto-posts replies and never creates fake reviews** — drafts are for a human to review, edit and approve. Author names are **dropped by default**.

*Triagem de avaliações de clientes (PT/EN/ES): temas, sentimento por regras transparentes, urgência, negativas sem resposta e rascunhos de resposta para aprovação humana. Resumo em português no final.*

## What it does

For each review it returns one dataset row with:

- `rating` (1–5, parsed from `5`, `"5 estrelas"`, `"4,5"`, `"4.5/5"`, `★★★★`) and `ratingBucket` (`detractor` 1–2, `neutral` 3, `promoter` 4–5)
- `sentiment` (`positive` / `neutral` / `negative`) from **transparent keyword rules combined with the rating** — rule-based, **not AI** — plus the raw `sentimentScore` so you can audit it
- `detectedLanguage` (`pt` / `en` / `es`) and `themes[]` detected from PT/EN/ES keyword dictionaries: `service`, `delivery`, `price`, `cleanliness`, `wait_time`, `quality`, `staff`, `food`, `location_parking`
- `urgencyScore` (0–100) and `priority` (`high` / `medium` / `low`): low rating, negative keywords (complaint / refund / health / legal and PT/ES equivalents), being unanswered, and being recent (relative to the newest review in the batch) all raise the score
- `unansweredNegative` — true when rating ≤ 2 or negative sentiment **and** not yet replied
- `suggestedReplyDraft` — a template draft in the detected language, matched to sentiment and main theme, with `replyDraftRequiresHumanApproval: true`. **A human must approve/edit it before posting; nothing is posted automatically.**
- `date` normalized to `YYYY-MM-DD` when parseable, `location`, `replied`, and `author` **only** if you turn off name dropping

Plus a `SUMMARY` key-value JSON: totals, counts by rating / sentiment / theme / location, average rating, unanswered-negatives count, an `answerFirst` top-10 list (unanswered reviews, highest urgency first — no author names when dropped), the chargeable count and any warnings.

## Input

| Field | Description |
| --- | --- |
| **Reviews (array)** | `[{ "rating": 5, "text": "...", "date": "2026-12-10", "location": "Loja Centro", "replied": false, "author": "..." }]`. PT/EN/ES aliases work: `nota`/`estrellas`, `texto`/`comentario`/`comentário`, `data`/`fecha`, `local`/`loja`/`unidad`, `respondido`/`hasReply`/`resposta`, `autor`/`nome`. |
| **Reviews (CSV text)** | Optional alternative/additional input. Paste CSV with a header row; comma or semicolon is auto-detected, quoted fields are supported, same header aliases as above. |
| **Drop author names** | Default **on**: names are removed from all output. Turn off only with a lawful basis to keep them. |
| **Language** | `auto` (detect PT/EN/ES per review), `pt`, `en` or `es`. |

**Cap: 10,000 reviews per run** (array + CSV combined). Above the cap, only the first 10,000 are triaged and charged, and the summary sets `truncated: true` with a warning — split larger batches into multiple runs.

### Example input (synthetic)

```json
{
  "reviews": [
    { "rating": 1, "text": "Péssimo atendimento, muita demora na fila e ninguém respondeu minha reclamação. Quero reembolso!", "date": "2026-12-12", "location": "Loja Centro", "replied": false },
    { "rating": 5, "text": "Atendimento excelente, comida deliciosa e lugar muito limpo. Recomendo!", "date": "2026-12-11", "location": "Loja Centro", "replied": true },
    { "rating": 2, "text": "Delivery was very slow and the staff was rude. Terrible experience.", "date": "2026-12-12", "location": "Downtown Store", "replied": false },
    { "rating": 4, "text": "Buen servicio y precio justo, pero la espera fue larga.", "date": "2026-12-10", "location": "Unidad Centro", "replied": false }
  ],
  "dropAuthorNames": true,
  "language": "auto"
}
```

CSV works too, e.g. `nota;texto;data;loja;respondido` with semicolons and quoted text.

## Output

Dataset: one row per review (JSON/CSV/Excel download). Example row (synthetic):

```json
{
  "index": 0,
  "rating": 1,
  "ratingBucket": "detractor",
  "sentiment": "negative",
  "sentimentScore": -4,
  "sentimentMethod": "rule-based keywords + rating (not AI)",
  "detectedLanguage": "pt",
  "themes": ["service", "wait_time"],
  "urgencyScore": 100,
  "priority": "high",
  "replied": false,
  "unansweredNegative": true,
  "date": "2026-12-12",
  "location": "Loja Centro",
  "text": "Péssimo atendimento, muita demora na fila e ninguém respondeu minha reclamação. Quero reembolso!",
  "suggestedReplyDraft": "Pedimos desculpas pela experiência com o atendimento. Isso não é o padrão que buscamos. Pode nos chamar no privado para resolvermos o seu caso?",
  "replyDraftRequiresHumanApproval": true
}
```

`SUMMARY` key-value JSON with `totalReviews`, `averageRating`, `countsByRating`, `countsBySentiment`, `countsByTheme`, `countsByLocation`, `unansweredNegativeCount`, `answerFirst` (top 10 to answer first) and `chargeableReviews`.

## Pricing

Pay-per-event: **US$0.0015 per review triaged = US$1.50 per 1,000 reviews** (event `review-triaged`), plus the default Actor start fee and platform usage set by Apify. Empty or unparseable input triages 0 reviews and charges 0 events. Reviews above the 10,000 cap are not triaged and not charged.

## Honest limits

- **Rule-based, not AI sentiment.** Themes and sentiment come from transparent PT/EN/ES keyword dictionaries combined with the star rating. Sarcasm, irony and unusual wording can be misread — use the urgency/answer-first list as triage, not as truth, and check high-priority reviews yourself.
- **Reply drafts need human approval.** `suggestedReplyDraft` is a starting template. A person should read the review, edit the draft and post it manually. This Actor never posts anything, never logs into any platform, and **never creates fake reviews**.
- **Privacy:** author names are dropped by default (`dropAuthorNames: true`) from rows and from the answer-first list. Only disable that if you have a lawful basis. You are responsible for having the right to process the reviews you paste.
- **Deterministic and offline:** no network calls, no scraping, no external APIs. Recency in the urgency score is measured against the newest review in your batch, not the run date.
- Dates in `DD/MM/YYYY` are read day-first (PT/ES convention); ambiguous US-style dates may be swapped. Unparseable dates/ratings come back as `null`.

## Resumo em português

Cole avaliações que você já tem (lista ou CSV, em português, inglês ou espanhol) e receba: temas detectados (atendimento, entrega, preço, limpeza, espera, qualidade, equipe, comida, estacionamento), sentimento por **regras de palavras-chave + nota (não é IA)**, nota de urgência, quais avaliações negativas estão **sem resposta**, uma lista **"responda primeiro"** com as 10 mais urgentes e um **rascunho de resposta** no idioma da avaliação **para aprovação humana** — nada é postado automaticamente e nenhuma avaliação falsa é criada. Nomes dos autores são removidos por padrão. Preço: **US$ 1,50 por 1.000 avaliações** triadas; entrada vazia não cobra nada. Limite de 10.000 avaliações por execução.
