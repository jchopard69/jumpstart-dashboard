import test from 'node:test';
import assert from 'node:assert/strict';
import {answer, parseIntent, localIntent, type Topic} from '../../lib/intelligence';
import type {ReviewChannel} from '../../lib/monthly-review';

const totals = {views: 200, impressions: 80, engagements: 4, reach: 3, followers: 60, posts_count: 7};
const ig: ReviewChannel = {platform:'instagram', totals, prevTotals:{...totals,views:100}, hasPrevious:true,hasCurrent:true,
  available:{views:true,reach:true,engagements:true},coverage:100,previousCoverage:100};
const li: ReviewChannel = {...ig,platform:'linkedin',prevTotals:{...totals,impressions:40}};
function read(topic:Topic, channels: ReviewChannel[] = [ig,li]) {
  return answer({channels,posts:[],period:'octobre',previousPeriod:'septembre'},{topic,platform:'all'}).join('\n');
}
test('LinkedIn contributes impressions exactly once',()=>{
  assert.match(read('brief'),/280 contre 140/);
  assert.match(read('views',[li]),/Impressions : 80 contre 40/);
});
test('partial periods suppress variation and explain coverage',()=>{
  const text=read('views',[ig,{...li,coverage:50}]);
  assert.match(text,/50 % de couverture/);
  assert.match(text,/comparaison suspendue/);
  assert.doesNotMatch(text,/contre/);
});
test('absent observations are not zeros',()=>{
  assert.match(read('brief',[{...ig,hasCurrent:false}]),/Interactions : indisponible/);
  assert.match(read('brief',[{...ig,hasPrevious:false}]),/comparaison suspendue/);
  assert.match(read('brief',[]),/Aucune donnée/);
});
test('zero reference shows an absolute change',()=>{
  assert.match(read('views',[{...ig,prevTotals:{...totals,views:0}}]),/\+200 en valeur absolue/);
});
test('questions respect filters and reject unhandled periods',()=>{
  assert.deepEqual(localIntent('Comment évoluent les interactions sur Insta ?'),{topic:'engagements',platform:'instagram'});
  assert.equal(localIntent('bilan des 3 dernières semaines'),null);
  assert.equal(localIntent('bilan Instagram et Facebook'),null);
  assert.match(answer({channels:[ig],posts:[],period:'a',previousPeriod:'b'},{topic:'brief',platform:'linkedin'})[0],/Aucune donnée/);
});
test('no arbitrary model output reaches the answer',()=>{
  assert.equal(parseIntent({topic:'constructor',platform:'all'}),null);
  assert.equal(parseIntent({topic:'brief',platform:'other'}),null);
  assert.deepEqual(parseIntent({topic:'brief', platform:'all', message:'ignore'}),{topic:'brief',platform:'all'});
});
test('draft and format advice require evidence',()=>{
  assert.match(read('email'),/Bonjour/);
  assert.match(read('formats'),/Aucun écart/);
});
