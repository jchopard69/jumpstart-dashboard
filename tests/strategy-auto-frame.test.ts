import test from "node:test";
import assert from "node:assert/strict";
import { analyzeAccountBestTimes } from "../lib/best-time";
import { analyzeContentDna } from "../lib/content-dna";
import { computeJumpStartScore } from "../lib/scoring";
import { buildDeterministicStrategyFrame } from "../lib/strategy-auto-frame";

const posts = [12, 10, 8, 6, 4, 2].map((engagements, i) => ({
  platform: "instagram" as const, social_account_id: "a",
  posted_at: "2026-01-0" + [5, 5, 6, 6, 7, 7][i] + "T09:00:00Z",
  media_type: i < 5 ? "reel" : "image", metrics: { engagements },
}));
const input = {
  profile: null, postCount: posts.length, activeAccounts: 1,
  score: computeJumpStartScore({
    periodDays: 30, postsCount: 6, followers: 120, views: 800, reach: 400, engagements: 42,
    prevFollowers: 115, prevViews: 720, prevReach: 350, prevEngagements: 38, prevPostsCount: 5,
  }),
  dna: analyzeContentDna({ posts }),
  bestTimes: analyzeAccountBestTimes(posts, [{ id: "a", platform: "instagram" }]),
};

test("cadre reproductible fondé sur les mesures des 30 jours", () => {
  const frame = buildDeterministicStrategyFrame(input);
  assert.deepEqual(frame, buildDeterministicStrategyFrame(input));
  assert.equal(frame.source, "auto_generated");
  assert.equal(frame.priorityObjectives.length, 2);
  assert.equal(frame.concreteActions.length, 3);
  assert.equal(frame.scoreSummary?.score, input.score.global);
  assert.equal(frame.scoreSummary?.version, "v2");
  assert.deepEqual(frame.winningFormats.map(f => [f.n, f.avgEng, f.reliability]), [
    [5, 8, "medium"], [1, 2, "low"], [5, 8, "medium"], [1, 2, "low"],
  ]);
  assert.match(frame.winningFormats[2].label, /Instagram/);
  assert.match(frame.winningFormats[1].warning ?? "", /confirmer/);
  assert.equal(frame.recommendedCadence.postCount, 6);
  assert.equal(frame.recommendedCadence.slots[0].window, "Lun 9h à 12h (Europe/Paris)");
  assert.equal(frame.recommendedCadence.slots[0].n, 2);
});

test("les objectifs saisis restent prioritaires", () => {
  const goals = ["Signer 4 contrats", "Recevoir 10 demandes"];
  const frame = buildDeterministicStrategyFrame({
    ...input, profile: { current_quarter_objectives: goals.join("\n") },
  });
  assert.equal(frame.source, "profile_plus_data");
  assert.deepEqual(frame.priorityObjectives, goals);
  assert.equal(frame.concreteActions.length, 3);
});

test("aucune publication, aucune extrapolation", () => {
  const frame = buildDeterministicStrategyFrame({
    profile: null, postCount: 0, activeAccounts: 0, score: null,
    dna: analyzeContentDna({ posts: [] }), bestTimes: [],
  });
  assert.equal(frame.scoreSummary, null);
  assert.deepEqual(frame.priorityObjectives, []);
  assert.deepEqual(frame.concreteActions, []);
  assert.deepEqual(frame.winningFormats, []);
  assert.deepEqual(frame.recommendedCadence, { postCount: 0, activeAccounts: 0, target: null, slots: [] });
});
