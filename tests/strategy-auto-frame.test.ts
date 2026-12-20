import test from "node:test";
import assert from "node:assert/strict";
import { analyzeAccountBestTimes } from "../lib/best-time";
import { analyzeContentDna } from "../lib/content-dna";
import { buildDeterministicStrategyFrame } from "../lib/strategy-auto-frame";

const posts = [12, 10, 8, 6, 4, 2].map((engagements, i) => ({
  platform: "instagram" as const, social_account_id: "a",
  posted_at: "2026-01-0" + [5, 5, 6, 6, 7, 7][i] + "T09:00:00Z",
  media_type: i < 5 ? "reel" : "image", metrics: { engagements },
}));
const input = {
  profile: null, networks: ["instagram","instagram","linkedin"], dna: analyzeContentDna({ posts }),
  bestTimes: analyzeAccountBestTimes(posts, [{ id: "a", platform: "instagram" }]),
};

test("cadre reproductible fondé sur les mesures des 30 jours", () => {
  const frame = buildDeterministicStrategyFrame(input);
  assert.deepEqual(frame, buildDeterministicStrategyFrame(input));
  assert.equal(frame.goals.length, 2);
  assert.equal(frame.pillars.length, 3);
  assert.equal(frame.actions.length, 4);
  assert.match(frame.actions[3][2], /30/);
  assert.match(frame.push, /reel/i);
  assert.match(frame.test, /deux ouvertures/);
  assert.equal(frame.cadence.length, 2);
  assert.match(frame.cadence[0].slots[0], /Lun 9h à 12h/);
  assert.ok(!("scoreSummary" in frame || "winningFormats" in frame));
});

test("les objectifs saisis restent prioritaires", () => {
  const goals = ["Signer 4 contrats", "Recevoir 10 demandes"];
  const frame = buildDeterministicStrategyFrame({
    ...input, profile: { current_quarter_objectives: goals.join("\n"), positioning: "Cap", editorial_pillars: "Terrain" },
  });
  assert.deepEqual(frame.goals, goals);
  assert.equal(frame.cap, "Cap");
  assert.equal(frame.pillars[0], "Terrain");
});

test("aucune publication, aucune extrapolation", () => {
  const frame = buildDeterministicStrategyFrame({
    profile: null, networks: [], dna: analyzeContentDna({ posts: [] }), bestTimes: [],
  });
  assert.deepEqual(frame.cadence, []);
  assert.equal(frame.savedGoals, 0);
  assert.equal(frame.actions.length, 4);
});
