import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildMetricDropAlert,
  buildScoreDropAlert,
  detectMetricDrops,
} from "../lib/alerting";

test("detectMetricDrops returns the metrics that materially declined", () => {
  const details = detectMetricDrops({
    current: {
      followers: 940,
      views: 700,
      reach: 600,
      engagements: 180,
    },
    previous: {
      followers: 1000,
      views: 1000,
      reach: 1000,
      engagements: 300,
    },
  });

  assert.deepEqual(
    details.map((detail) => detail.key).sort(),
    ["engagements", "followers", "reach", "views"]
  );
});

test("buildMetricDropAlert ignores low-signal baselines", () => {
  const alert = buildMetricDropAlert({
    current: {
      followers: 30,
      views: 20,
      reach: 15,
      engagements: 5,
    },
    previous: {
      followers: 40,
      views: 25,
      reach: 18,
      engagements: 6,
    },
  });

  assert.equal(alert, null);
});

test("buildMetricDropAlert returns a generic performance warning", () => {
  const alert = buildMetricDropAlert({
    current: {
      followers: 980,
      views: 700,
      reach: 760,
      engagements: 200,
    },
    previous: {
      followers: 1000,
      views: 1000,
      reach: 1000,
      engagements: 300,
    },
  });

  assert.ok(alert);
  assert.equal(alert?.title, "Baisse de performance détectée");
  assert.match(alert?.message ?? "", /vues -30%/i);
  assert.match(alert?.message ?? "", /engagements -33%/i);
  assert.equal(alert?.metadata.severity, "medium");
  assert.equal(
    alert?.metadata.recommended_action,
    "Comparer les contenus récents avec les formats les plus engageants et préparer une variante plus interactive."
  );
  assert.equal(alert?.metadata.recommended_href, "#dashboard-content");
});

test("buildScoreDropAlert requires a meaningful drop", () => {
  assert.equal(
    buildScoreDropAlert({
      currentScore: 72,
      previousScore: 78,
      currentGrade: "B+",
      previousGrade: "A",
    }),
    null
  );

  const alert = buildScoreDropAlert({
    currentScore: 64,
    previousScore: 78,
    currentGrade: "B",
    previousGrade: "A",
  });

  assert.ok(alert);
  assert.equal(alert?.title, "Score JumpStart en baisse");
  assert.match(alert?.message ?? "", /78\/100 à 64\/100/);
  assert.equal(alert?.metadata.recommended_href, "#dashboard-priorities");
});

test("buildMetricDropAlert marks severe drops as high severity", () => {
  const alert = buildMetricDropAlert({
    current: {
      followers: 1000,
      views: 500,
      reach: 480,
      engagements: 80,
    },
    previous: {
      followers: 1000,
      views: 1000,
      reach: 1000,
      engagements: 200,
    },
  });

  assert.ok(alert);
  assert.equal(alert?.title, "Baisse de performance prioritaire");
  assert.equal(alert?.metadata.severity, "high");
});

test("la qualité de collecte prime sur les baisses de métriques et de score", () => {
  const current = { followers: 0, views: 0, reach: 0, engagements: 0, postsCount: 0 };
  const previous = { followers: 100, views: 100, reach: 100, engagements: 100, postsCount: 10 };
  for (const dataQuality of [{ overallCoverage: 99 }, { staleSync: true }, { freshness: "stale" }, { status: "failed" }, { status: "partial" }] as const) {
    const params = { current, previous, dataQuality };
    assert.deepEqual(detectMetricDrops(params), []);
    assert.equal(buildMetricDropAlert(params)?.metadata.type, "data_quality");
    assert.equal(buildScoreDropAlert({ currentScore: 10, previousScore: 80, dataQuality }), null);
  }
  assert.equal(detectMetricDrops({ current, previous, dataQuality: { overallCoverage: 100, staleSync: false } }).length, 5);
});
