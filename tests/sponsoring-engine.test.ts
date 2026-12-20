import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSponsoringReport, matchSponsorInPost } from "../lib/sponsoring/engine";

const sponsor = {
  id: "a", name: "Énergie", aliases: ["@daikin", "Daikin France", "A+B", "x"],
  hashtags: ["#DaikinStarligue", "Équipe"], is_active: true,
  target_posts: 4, target_impressions: 5000, cpm_eur: 12.5
};
const post = { id: "1", caption: "Merci @Daikin, Daikin France et #DaikinStarligue",
  platform: "instagram", metrics: { impressions: 2500, views: 100, likes: 10, comments: 2, shares: 3, saves: 1 } };

test("Nom, mentions, accents, hashtags et ponctuation littérale", () => {
  for (const caption of ["ENERGIE", "@DAIKIN", "#equipe", "DaikinStarligue", "A+B"]) {
    assert.ok(matchSponsorInPost(sponsor, { caption }).matched);
  }
  for (const caption of ["énergies @daikin_pro x AAB", null, "#EquipeBis"]) {
    assert.equal(matchSponsorInPost(sponsor, { caption }).matched, false);
  }
});

test("Une seule attribution par post et partenaire, objectifs et CPM", () => {
  const report = buildSponsoringReport([sponsor, {...sponsor, id: "b"}], [post, post], {});
  assert.deepEqual(report.totals, { sponsorsCount: 2, postsCount: 1, impressions: 5000, emvEur: 62.5 });
  const row = report.sponsors[0];
  assert.equal(row.postsProgressPct, 25);
  assert.equal(row.impressionsProgressPct, 50);
  assert.equal(row.emvEur, 31.25);
  assert.deepEqual(row.byPlatform.instagram, { postsCount: 1, impressions: 2500, engagements: 16 });
});

test("Périmètre vide, inactivité et absence d’objectif", () => {
  assert.equal(buildSponsoringReport([], [post]).totals.postsCount, 0);
  assert.equal(buildSponsoringReport([{...sponsor, is_active:false}], [post]).sponsors.length, 0);
  const row = buildSponsoringReport([{...sponsor, target_posts:0}], []).sponsors[0];
  assert.equal(row.postsProgressPct, null);
  assert.equal(row.emvEur, 0);
  assert.deepEqual(row.evidencePosts, []);
});

test("Mesures de repli, zéro explicite et cinq meilleures preuves", () => {
  const posts = [0,1,2,3,4,5,6].map(i => ({...post, id:String(i),
    metrics:{ impressions:i === 0 ? 0 : null, views:i === 1 ? null : i+1, reach:20, engagements:2 }}));
  const row = buildSponsoringReport([sponsor], posts).sponsors[0];
  assert.equal(row.impressions, 45);
  assert.equal(row.engagements, 14);
  assert.deepEqual(row.evidencePosts.map(p => p.id), ["1","6","5","4","3"]);
});
