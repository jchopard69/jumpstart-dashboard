import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCreativeIntelligence as build, classifyHook } from "../lib/creative-intelligence.ts";

function posts(media_type: string, count: number, likes: number) {
  return Array.from({ length: count }, () => ({ media_type, platform: "instagram", metrics: { likes } }));
}

test("accroches selon la première ligne et la longueur totale", () => {
  assert.equal(classifyHook("Pourquoi ces 3 choix"), "question");
  assert.equal(classifyHook("Une bonne idée ?"), "question");
  assert.equal(classifyHook("Une hausse de 30 %"), "stat");
  assert.equal(classifyHook("Découvrez notre offre"), "direct");
  assert.equal(classifyHook("Hier en coulisses\nPourquoi 3 ?"), "story");
  assert.equal(classifyHook("a".repeat(14)), "visual_only");
  assert.equal(classifyHook(null), "visual_only");
});

test("bornes de longueur, médiane et indice", () => {
  const result = build([79,80,220,221].map((n,i) => ({ caption: "a".repeat(n), likes: [1,5,7,3][i] })));
  assert.deepEqual(result.bands.map(b => b.sampleSize), [1,2,1]);
  assert.equal(result.winner?.median, 6);
  assert.equal(result.winner?.index, 150);
});

test("seuils inclusifs et priorité à la reproduction dès trois posts", () => {
  const result = build([...posts("image",15,100), ...posts("video",3,115), ...posts("text",2,120),
    ...posts("reel",5,75), ...posts("album",4,60)]);
  assert.deepEqual(result.matrix.reproduce.map(r => r.sampleSize), [3]);
  assert.deepEqual(result.matrix.test.map(r => r.sampleSize), [15,2,4]);
  assert.deepEqual(result.matrix.stop.map(r => r.sampleSize), [5]);
  assert.equal(result.matrix.stop[0].reliability, "medium");
  assert.equal(result.matrix.test[0].reliability, "high");
});

test("absence de mesures et médiane nulle", () => {
  assert.equal(build([]).baseline, null);
  const result = build([{ metrics: { shares: null, saves: null } }, ...posts("image",3,0)]);
  assert.deepEqual(result.top, []);
  assert.deepEqual(result.byFormat, []);
  assert.equal(result.matrix.test[0].index, null);
  assert.equal(result.sampleSize, 3);
});

test("taux sur les seules expositions mesurées et classement réel", () => {
  const result = build([0,2,4,6,8].map(shares => ({ url: "https://example.org/" + shares,
    metrics: { shares, views: 100, saves: null } })));
  assert.equal(result.top.length, 3);
  assert.equal(result.top[0].example.url, "https://example.org/8");
  assert.deepEqual(result.byFormat[0].rates[1].shares, { percent: 4, sampleSize: 5 });
  assert.equal(result.byFormat[0].rates[1].saves, null);
});

test("Les partages seuls déterminent les publications les plus partagées", () => {
  const result = build([{ metrics: { saves: 99, shares: 1 } }, { metrics: { saves: 0, shares: 7 } }]);
  assert.deepEqual(result.top.map(post => post.shares), [7, 1]);
});
