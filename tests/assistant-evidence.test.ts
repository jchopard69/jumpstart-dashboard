import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveEvidence } from "../lib/assistant/evidence";

test("Les preuves inventées et dupliquées disparaissent et la collecte incomplète est signalée", () => {
  const card = { id: "post:1", title: "Vidéo", detail: "10 vues", url: "https://example.org", date: "2026-01-01" };
  const result = resolveEvidence({
    answer: "Bilan", summary: "Résumé", recommendations: [], limitations: [],
    evidenceIds: ["post:2", "post:1", "post:1", "__proto__"]
  }, { evidence: [card], incomplete: ["Studio"] });
  assert.deepEqual(result.evidence, [card]);
  assert.deepEqual(result.evidenceIds, ["post:1"]);
  assert.match(result.limitations[0], /partielle ou obsolète.*Studio/);
});
