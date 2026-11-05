import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { consolidatedChange } from '../lib/monthly-reading';
import { measuredFields } from '../lib/measurement';
import { buildDrivers, channelChange, recapChannelChange, recapMetricLabel, recapRowValue, type ReviewChannel } from '../lib/monthly-review';

const linkedin: ReviewChannel = {
  platform: 'linkedin', totals: { views: 9999, impressions: 300, followers: 20, reach: 0, engagements: 8, posts_count: 2 },
  prevTotals: { views: 9999, impressions: 100, followers: 18, reach: 0, engagements: 4, posts_count: 1 },
  available: { views: false, reach: true, engagements: true }, hasCurrent: true, hasPrevious: true, coverage: 100, previousCoverage: 100,
};
const facebook: ReviewChannel = { ...linkedin, platform: 'facebook', available: { ...linkedin.available, views: true }, totals: { ...linkedin.totals, views: 200, impressions: 800 }, prevTotals: { ...linkedin.prevTotals!, views: 100, impressions: 400 } };

test('all-network recap includes LinkedIn impressions once, using the same scope in both periods', () => {
  const result = consolidatedChange([facebook, linkedin], 'views');
  assert.equal(result.current, 500); assert.equal(result.previous, 200); assert.equal(result.percent, 150);
  const drivers = buildDrivers([facebook, linkedin], 'views');
  assert.equal(drivers.reduce((s, d) => s + (d.difference ?? 0), 0), result.difference);
  assert.equal(channelChange(linkedin, 'views').current, null);
  assert.equal(recapMetricLabel([facebook, linkedin], 'views'), 'Vues et impressions');
  assert.equal(recapMetricLabel([linkedin], 'views'), 'Impressions');
  assert.equal(recapMetricLabel([facebook], 'views'), 'Vues');
});
test('daily curve uses impressions for LinkedIn, views for the other networks, and retains zero', () => {
  const row = { date: '2026-10-01', platform: 'linkedin', views: 9999, impressions: 300, engagements: 8, followers: 20, reach: 0 };
  assert.equal(recapRowValue(row, 'views', linkedin), 300);
  assert.equal(recapRowValue({ ...row, impressions: 0 }, 'views', linkedin), 0);
  assert.equal(recapRowValue({ ...row, impressions: null }, 'views', linkedin), null);
  assert.equal(recapRowValue({ ...row, platform: 'facebook', views: 200 }, 'views', facebook), 200);
});
test('missing LinkedIn impressions stay absent and prevent a misleading consolidated comparison', () => {
  const missing = measuredFields([{ platform: 'linkedin', impressions: null }], 'linkedin');
  const channel = { ...linkedin, previousMeasured: missing };
  assert.equal(recapChannelChange(channel, 'views').previous, null);
  assert.equal(consolidatedChange([facebook, channel], 'views').percent, null);
  const zero = measuredFields([{ platform: 'linkedin', impressions: 0 }], 'linkedin');
  assert.equal(recapChannelChange({ ...linkedin, measured: zero, totals: { ...linkedin.totals, impressions: 0 } }, 'views').current, 0);
});

test('PDF recaps include LinkedIn impressions for every client and retain the correct label', async () => {
  register('./helpers/report-loader.mjs', import.meta.url);
  const { prepareReport } = await import('../lib/prepare-report');
  const row = { date: '2026-10-01', platform: 'linkedin', views: null, impressions: 300, engagements: 8, followers: 20, reach: 0 };
  const data = {
    totals: linkedin.totals, prevTotals: linkedin.prevTotals, metrics: [row], prevMetrics: [{ ...row, date: '2026-09-01', impressions: 100 }],
    posts: [], perPlatform: [{ ...linkedin, delta: linkedin.totals }], lastSync: null,
    range: { start: new Date(2026, 9, 1), end: new Date(2026, 9, 31) }, prevRange: { start: new Date(2026, 8, 1), end: new Date(2026, 8, 30) },
  } as unknown as Parameters<typeof prepareReport>[0]['data'];
  for (const tenantId of ['client-a', 'client-b', 'client-c']) {
    const report = await prepareReport({ data, accounts: [], tenantName: tenantId, tenantId });
    const visibility = report.kpis.find(k => k.label === 'Impressions');
    assert.equal(visibility?.value, 300); assert.equal(visibility?.delta, 200);
  }
});
