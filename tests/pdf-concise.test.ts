import assert from 'node:assert/strict';
import {test} from 'node:test';
import {computeJumpStartScore} from '../lib/scoring';
import {buildContentObservatory} from '../lib/content-observatory';
import {normalizeReviewPost} from '../lib/monthly-review';
import {renderToBuffer} from '@react-pdf/renderer';
import {PdfDocument, type PdfDocumentProps} from '../lib/pdf-document';

test('monthly PDF keeps five illustrated posts on one page per network despite long captions',async()=>{
  const platforms=['facebook','youtube'].map(platform=>({platform,accountNames:['Compte client'],hasCurrentMetrics:true,hasPreviousMetrics:true,totals:{followers:60000,views:1369035,reach:0,engagements:43151,posts_count:72},prevTotals:{followers:59859,views:171047,reach:0,engagements:5936,posts_count:10},available:{views:true,reach:false,engagements:true},delta:{followers:0,views:0,reach:0,engagements:0,posts_count:0}}));
  const props:PdfDocumentProps={tenantName:'Ligue Nationale de Handball',rangeLabel:'01/09/2026 - 30/09/2026',prevRangeLabel:'01/08/2026 - 31/08/2026',generatedAt:'13/10/2026',platforms,kpis:[{label:'Vues',value:1369035,delta:700.4}],posts:platforms.flatMap(p=>Array.from({length:20},(_,i)=>({platform:p.platform,date:'27 sept. 2026',caption:'Une légende très longue '.repeat(100),thumbnailUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',visibility:{label:'Vues' as const,value:10000-i*100},engagements:250}))),metrics:[],shootDays:0,shoots:[],documents:[]};
  props.score = computeJumpStartScore({ followers: 60000, views: 1369035, reach: 0, engagements: 43151, postsCount: 72, prevFollowers: 59859, prevViews: 171047, prevReach: 0, prevEngagements: 5936, prevPostsCount: 10, periodDays: 30 });
  props.contentObservatory = buildContentObservatory(Array.from({ length: 5 }, (_, i) =>
    normalizeReviewPost({ id: String(i), platform: "facebook", social_account_id: "a", media_type: "image", metrics: { engagements: 250 } })));
  const pdf=await renderToBuffer(PdfDocument(props));
  // Verify real PDF pagination: one global page plus stats and top 5 for each network.
  assert.equal([...pdf.toString('latin1').matchAll(/\/Type \/Page\b/g)].length,5);
});

test("Le rapport privilégie les résultats et les formats mesurés", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../lib/pdf-document.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /point de méthode|méthodologie|limites des données|getPlatformNotes|Les définitions de visibilité/i);
  for (const label of ["JumpStart Score v2","Point fort","Levier prioritaire","Content DNA","n = {f.engagements.count}","Top 5 des contenus"])
    assert.ok(source.includes(label));
});

import { sample, highVolume, sparse } from "../scripts/render-report-sample";

for (const [scenario, props, expected] of [
  ["standard", sample, 5],
  ["volumineux", highVolume, 5],
  ["collecte incomplète", sparse, 3],
] as const) {
  test(`Pagination A4 du rapport ${scenario}`, async () => {
    const pdf = await renderToBuffer(PdfDocument(props));
    assert.equal(pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length, expected);
    for (const { platform } of props.platforms) {
      const values = props.posts.filter(post => post.platform === platform).slice(0, 5).map(post => post.visibility.value);
      assert.deepEqual(values, [...values].sort((a, b) => b - a));
    }
  });
}
