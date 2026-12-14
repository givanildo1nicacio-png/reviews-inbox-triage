import { Actor } from 'apify';
import { triageReviews } from './triage.js';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
const { rows, summary } = triageReviews(input);

await Actor.pushData(rows);
await Actor.setValue('SUMMARY', summary);

// Monetization (see README "Pricing"): this Actor charges a custom
// pay-per-event event named "review-triaged" (US$0.0015 per event =
// US$1.50 per 1,000 reviews triaged), defined in the Apify monetization
// wizard. Charging happens after the data is saved; empty/unparseable
// input yields chargeableReviews = 0 and is free.
if (summary.chargeableReviews > 0) {
  try {
    await Actor.charge({ eventName: 'review-triaged', count: summary.chargeableReviews });
  } catch (error) {
    // No price configured yet (e.g. private development runs): keep the run
    // successful, but make the missing billing visible in the log.
    console.warn(`Charging skipped: ${error?.message ?? error}`);
  }
}

console.log(
  `Triaged ${summary.totalReviews} reviews ` +
  `(${summary.unansweredNegativeCount} unanswered negatives, average rating ${summary.averageRating ?? 'n/a'})`,
);
await Actor.exit();
