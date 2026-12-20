import assert from "node:assert/strict";
import { test } from "node:test";

import { computeJumpStartScore, SCORE_VERSION } from "../lib/scoring.ts";

test("computeJumpStartScore penalizes missing reach when followers exist", () => {
  const score = computeJumpStartScore({
    followers: 1_000,
    views: 5_000,
    reach: 0,
    engagements: 250,
    postsCount: 10,
    prevFollowers: 950,
    prevViews: 4_500,
    prevReach: 3_000,
    prevEngagements: 200,
    prevPostsCount: 8,
    periodDays: 30,
  });

  const reach = score.subScores.find((item) => item.key === "reach");

  assert.equal(reach?.value, 0);
  assert.ok(score.global < 80);
});

test("computeJumpStartScore uses restored reach in the global score", () => {
  const withoutReach = computeJumpStartScore({
    followers: 1_000,
    views: 5_000,
    reach: 0,
    engagements: 250,
    postsCount: 10,
    prevFollowers: 950,
    prevViews: 4_500,
    prevReach: 3_000,
    prevEngagements: 200,
    prevPostsCount: 8,
    periodDays: 30,
  });
  const withReach = computeJumpStartScore({
    followers: 1_000,
    views: 5_000,
    reach: 3_000,
    engagements: 250,
    postsCount: 10,
    prevFollowers: 950,
    prevViews: 4_500,
    prevReach: 2_500,
    prevEngagements: 200,
    prevPostsCount: 8,
    periodDays: 30,
  });

  assert.ok(withReach.global > withoutReach.global);
  assert.ok((withReach.subScores.find((item) => item.key === "reach")?.value ?? 0) > 0);
});

test("le score v2 explique la note et le gain pondéré", () => {
  const score = computeJumpStartScore({
    followers: 1000, views: 1000, reach: 0, engagements: 60, postsCount: 0,
    prevFollowers: 1000, prevViews: 900, prevReach: 700, prevEngagements: 50, prevPostsCount: 10, periodDays: 30,
  });
  assert.equal(SCORE_VERSION, "v2");
  assert.equal(score.version, SCORE_VERSION);
  assert.equal(score.subScores.reduce((sum, p) => sum + p.weight, 0), 100);
  assert.equal(Math.round(score.subScores.reduce((sum, p) => sum + p.contribution, 0)), score.global);
  assert.equal(score.strength.key, "engagement");
  assert.equal(score.strength.status, "fort");
  assert.equal(score.primaryLever.key, "reach");
  assert.equal(score.primaryLever.status, "levier");
});
