import { consolidatedChange } from './monthly-reading';
import { buildDrivers, recapMetricLabel, reviewNumber as n, type ReviewChannel, type ReviewPost, type ReviewMetric } from './monthly-review';
import { buildContentIntelligence } from './content-intelligence';
import { PLATFORM_LABELS, type Platform } from './types';

export const topics = {
  brief: 'Bilan de direction', views: 'Visibilité', engagements: 'Interactions',
  followers: 'Abonnés', posts_count: 'Publications', formats: 'Formats à tester',
  top: 'Top interactions', quality: 'Données à vérifier', email: 'Brouillon de mail'
};
export type Topic = keyof typeof topics;
export type Intent = { topic: Topic; platform: Platform | 'all' };
export function parseIntent(input: unknown): Intent | null {
  if (!input || typeof input !== 'object') return null;
  const { topic, platform } = input as Intent;
  if (typeof topic !== 'string' || typeof platform !== 'string' ||
      !Object.prototype.hasOwnProperty.call(topics, topic) ||
      (platform !== 'all' && !Object.prototype.hasOwnProperty.call(PLATFORM_LABELS, platform))) return null;
  return { topic, platform };
}

export function localIntent(question: string): Intent | null {
  const q = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const platforms = (Object.keys(PLATFORM_LABELS) as Platform[]).filter(p =>
    q.includes(p) || (p === 'instagram' && /\b(insta|ig)\b/.test(q)) ||
    (p === 'twitter' && /\bx\b/.test(q)) || (p === 'facebook' && /\bfb\b/.test(q)));
  if (platforms.length > 1 || /\d|semaine|hier|demain|saison|taux|roi|budget|vente|portee|sponsor/.test(q)) return null;
  const rules: [RegExp, Topic][] = [
    [/mail|courriel/, 'email'], [/qualite|manqu|incomplet|fiab/, 'quality'],
    [/format|tester/, 'formats'], [/top|meilleur|performant/, 'top'],
    [/abonn|follower/, 'followers'], [/interaction|engagement/, 'engagements'],
    [/visibil|vues|impression/, 'views'], [/combien de (post|publication)/, 'posts_count'],
    [/bilan|comex|synthese|resume|evolution|baisse|hausse/, 'brief']
  ];
  const topic = rules.find(([pattern]) => pattern.test(q))?.[1];
  return topic ? { topic, platform: platforms[0] ?? 'all' } : null;
}

type Scope = {
  channels: ReviewChannel[]; posts: ReviewPost[]; accountNames?: Record<string,string>;
  period: string; previousPeriod: string;
};
const signed = (value: number) => (value > 0 ? '+' : '') + n(value);
export function answer(data: Scope, intent: Intent) {
  const { topic, platform } = intent;
  const channels = data.channels.filter(c => platform === 'all' || c.platform === platform);
  const posts = data.posts.filter(p => channels.some(c => c.platform === p.platform));
  const names = channels.map(c => PLATFORM_LABELS[c.platform]).join(', ');
  const header = [names + ' · ' + data.period, 'Période de référence : ' + data.previousPeriod];
  if (!channels.length) return ['Aucune donnée pour cette sélection. Vérifiez les filtres du bilan.'];
  const warnings = channels.flatMap(c => {
    const label = PLATFORM_LABELS[c.platform];
    return [
      !c.hasCurrent || c.coverage !== 100 ? label + ' · période étudiée : ' + (c.hasCurrent ? n(c.coverage) + ' % de couverture' : 'aucun relevé') : '',
      !c.hasPrevious || c.previousCoverage !== 100 ? label + ' · référence : ' + (c.hasPrevious ? n(c.previousCoverage) + ' % de couverture' : 'aucun relevé') : ''
    ].filter(Boolean);
  });
  const metrics: ReviewMetric[] = ['views','engagements','posts_count','followers'];
  function explain(metric: ReviewMetric, detail = false) {
    const label = recapMetricLabel(channels, metric);
    const change = consolidatedChange(channels, metric);
    const drivers = buildDrivers(channels, metric);
    const missing = drivers.filter(d => d.current == null || d.previous == null);
    const comparable = !warnings.length && !missing.length && change.sameScope && change.difference != null;
    const value = change.current == null ? 'indisponible' : n(change.current);
    const partial = drivers.some(d => d.current == null) && change.current != null;
    const result = label + ' : ' + value + (partial ? ' (partiel)' : '');
    if (!comparable) return [result + ' · comparaison suspendue' +
      (missing.length ? ' (' + missing.map(d=>d.label).join(', ') + ' sans mesure comparable)' : '') + '.'];
    const delta = change.percent == null ? signed(change.difference!) + ' en valeur absolue' : signed(change.percent) + ' %';
    const lines = [result + ' contre ' + n(change.previous) + ' (' + delta + ').'];
    if (detail) {
      for (const d of drivers) lines.push(d.label + ' · ' + n(d.current) + ' contre ' + n(d.previous) + ' (' + signed(d.difference!) + ').');
      lines.push('Les écarts par réseau décrivent la variation observée. Ils ne suffisent pas à en établir la cause.');
    }
    return lines;
  }
  if (topic === 'quality') return [...header, ...warnings,
    ...metrics.flatMap(m => buildDrivers(channels,m).filter(d => d.current == null || d.previous == null)
      .map(d => d.label + ' · ' + recapMetricLabel([channels.find(c=>c.platform===d.platform)!],m) + ' indisponible sur au moins une période.')),
    'Couverture des relevés (période / référence) : ' + channels.map(c=>PLATFORM_LABELS[c.platform]+' '+n(c.coverage)+' % / '+n(c.previousCoverage)+' %').join(', ')];
  if (topic === 'top') {
    const ranked = posts.filter(p => p.engagements != null).sort((a,b)=>b.engagements! - a.engagements!);
    return [...header, 'Interactions cumulées à la collecte · ' + ranked.length + ' publications mesurées sur ' + posts.length + '.',
      ...ranked.slice(0,5).map((p,i) => (i+1) + '. ' + PLATFORM_LABELS[p.platform] + ' · ' + (data.accountNames?.[p.accountId] || p.format) + ' · ' + p.date.slice(0,10) + ' · ' + n(p.engagements) + ' interactions — ' + p.caption.slice(0,90)),
      'Le classement ne corrige ni l’ancienneté ni la sponsorisation.'];
  }
  const tests = () => buildContentIntelligence(posts).flatMap(a => {
    const o = a.opportunity;
    return o ? [(data.accountNames?.[a.accountId] || PLATFORM_LABELS[a.platform]) + ' · Tester à nouveau le format ' + o.best.format +
      '. Médiane de ' + n(o.best.median) + ' ' + a.unit + ' sur ' + o.best.eligible + ' contenus contre ' +
      n(o.other.median) + ' pour ' + o.other.format + ' (' + o.other.eligible + ' contenus). Comparer à sept jours sur le même compte.'] : [];
  });
  if (topic === 'formats') {
    const ideas = tests();
    return [...header, ...warnings, ...(ideas.length ? ideas : ['Aucun écart suffisamment documenté entre formats comparables sur un même compte.'])];
  }
  if (topic !== 'brief' && topic !== 'email') return [...header, ...warnings, ...explain(topic, true)];
  const lines = [...header, ...warnings, ...metrics.flatMap(m=>explain(m)), ...tests().slice(0,3)];
  return topic === 'email' ? ['Bonjour,', 'Voici le bilan des réseaux sociaux pour la période sélectionnée.', ...lines,
    warnings.length ? 'Certains relevés restent à vérifier avant de conclure sur les évolutions.' : 'Je vous propose de faire le point ensemble sur les prochains contenus.', 'Bonne journée,'] : lines;
}
