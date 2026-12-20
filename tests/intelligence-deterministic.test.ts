import { test } from "node:test";
import assert from "node:assert/strict";
import { buildContext, type AssistantContext } from "../lib/assistant/context";
import { buildDeterministicBrief, answerDeterministically } from "../lib/assistant/deterministic-brief";

const range = { start: new Date(2026, 1, 1), end: new Date(2026, 1, 2) };
const totals = { views: 937, followers: 42, posts_count: 3, engagements: 36, reach: 120 };
const context = buildContext({
  range, prevRange: range, totals, prevTotals: { ...totals, posts_count: 2 },
  metrics: [{ platform: "facebook", social_account_id: "a", date: "2026-02-01", ...totals }], prevMetrics: [],
  perPlatform: [{ platform: "facebook", totals, prevTotals: { ...totals, posts_count: 2 }, available: { views: true, engagements: true, reach: true } }],
  posts: [9,12,15].map(n => ({
    id: String(n), social_account_id: "a", platform: "facebook", url: "https://example.org/" + n,
    media_type: "image", posted_at: "2026-02-01", metrics: { engagements: n }
  }))
} as unknown as Parameters<typeof buildContext>[0],
[{ id: "a", platform: "facebook", account_name: "Studio" }] as Parameters<typeof buildContext>[1], null, null);

test("Synthèse locale fidèle aux mesures, sans extrapolation ni dépendance à un fournisseur", () => {
  const brief = buildDeterministicBrief(context);
  assert.deepEqual(brief, buildDeterministicBrief(context));
  assert.match(brief.overview, /937[\s\S]*36[\s\S]*3[\s\S]*42/);
  assert.match(brief.overview, /Publications : 3 \(\+50 %\)/);
  assert.doesNotMatch(brief.overview, /Vues : 937 \(/);
  assert.match(brief.score, /JumpStart Score v2.*Point fort.*Levier prioritaire/);
  assert.match(brief.dna, /12 interactions médianes.*n = 3.*Échantillon réduit/);
  assert.equal(brief.evidence[0].url, "https://example.org/15");
  assert.match(brief.limitations.join(" "), /Studio/);
  assert.equal(brief.recommendations.length, 3);
});

test("Sans relevés, aucun résultat chiffré ni lien inventé", () => {
  const empty: AssistantContext = { period: [], reference: [], evidence: [], incomplete: [] };
  const result = answerDeterministically("Bilan", empty);
  assert.match(result.summary, /Aucun indicateur/);
  assert.doesNotMatch(JSON.stringify(result), /\d|undefined|NaN|null/);
  assert.deepEqual(result.evidence, []);
});

test("Les réponses rapides ciblent les preuves demandées", () => {
  const brief = buildDeterministicBrief(context);
  for (const [question, expected] of [["Pourquoi ces publications ?", "Top publications"], ["Quels formats tester ?", "Content DNA"], ["Quel réseau a progressé ?", "Aucune évolution comparable"], ["Synthèse", "937"]]) {
    const result = answerDeterministically(question, brief);
    assert.deepEqual(result, answerDeterministically(question, context));
    assert.ok(result.answer.includes(expected));
  }
});

for (const [question, proof] of [
  ["Quels formats tourner cette semaine ?", /12 interactions médianes/],
  ["Quels posts ont le plus engagé et pourquoi ?", /15 interactions/],
  ["Synthèse prête à envoyer à ma direction", /937[\s\S]*JumpStart Score v2/],
  ["Quels comptes ou données méritent une vérification ?", /Studio.*%/]
] as const) {
  test(question, () => {
    const result = answerDeterministically(question, context);
    assert.match(result.answer, proof);
    assert.ok(result.recommendations.length);
    assert.doesNotMatch(JSON.stringify(result), /[\u2013\u2014]|\b(?:déterministe|RLS|provider|LLM|JSON|API|fallback)\b/i);
  });
}
