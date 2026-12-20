'use client';

import { useState } from 'react';
import { answer, localIntent, parseIntent, topics, type Intent, type Topic } from '@/lib/intelligence';
import { PLATFORM_LABELS } from '@/lib/types';

type Props = Parameters<typeof answer>[0] & { ai: boolean; context?: string };
export function IntelligencePanel(props: Props) {
  const [intent, select] = useState<Intent>({topic:'brief', platform:'all'});
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [external, setExternal] = useState(false);
  const lines = answer(props, intent);
  function show(next: Intent | null, message = '') {
    if (next) select(next);
    setStatus(next ? message : 'Question non reconnue. Le dernier résultat reste affiché. Choisissez un sujet ou modifiez les filtres du bilan.');
  }
  async function ask() {
    if (!props.ai || !external) return show(localIntent(question));
    setBusy(true);
    try {
      const res = await fetch('/api/intelligence', {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({question})});
      if (!res.ok) throw new Error();
      show(parseIntent((await res.json()).intent), 'Sujet identifié par IA. Calcul effectué dans le dashboard.');
    } catch {
      show(localIntent(question), 'IA indisponible. Lecture locale de la question.');
    } finally { setBusy(false); }
  }
  return <section className="review-panel" aria-label="JumpStart Intelligence">
    <div className="rounded-2xl border border-violet-200 bg-white p-5 text-slate-900 space-y-4">
      <span className="review-eyebrow">JumpStart Intelligence · Pilote agence</span>
      <h2 className="text-xl font-bold">Que retenir de cette période ?</h2>
      <p className="text-sm">{props.period} · Les réponses suivent les filtres du bilan. Pour changer les dates, utilisez le sélecteur au-dessus.</p>
      {props.context && <p className="rounded-xl bg-violet-50 p-3 whitespace-pre-wrap">Objectif du compte · {props.context}</p>}
      <form className="flex flex-wrap gap-2" onSubmit={e=>{ e.preventDefault(); void ask(); }}>
        <input aria-label="Question sur le bilan" placeholder="Comment évoluent les interactions sur Instagram ?" maxLength={300}
          className="min-w-0 flex-1 basis-64 rounded-xl border border-slate-300 p-3" value={question} disabled={busy} onChange={e=>setQuestion(e.target.value)}/>
        <button className="rounded-xl bg-violet-700 text-white px-4 py-2 disabled:opacity-50" disabled={busy || !question.trim()}>{busy?'Analyse…':'Analyser'}</button>
      </form>
      {props.ai && <label className="block text-sm"><input type="checkbox" checked={external} disabled={busy} onChange={e=>setExternal(e.target.checked)}/> Interpréter la question avec Anthropic. Seul le texte saisi sera transmis. Évitez les informations confidentielles.</label>}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(topics) as Topic[]).map(topic=><button type="button" disabled={busy} key={topic}
          className={'rounded-full border px-3 py-2 text-sm '+(topic===intent.topic?'bg-violet-100 border-violet-500':'border-slate-200')}
          aria-pressed={topic===intent.topic} onClick={()=>show({topic,platform:'all'})}>{topics[topic]}</button>)}
      </div>
      <div role="status" className="text-sm text-violet-800">{status}</div>
      <div aria-live="polite" className="space-y-2 border-t pt-4">
        <h3 className="font-bold">{topics[intent.topic]} · {intent.platform==='all'?'Sélection du bilan':PLATFORM_LABELS[intent.platform]}</h3>
        {lines.map((line,i)=><p className="break-words text-sm leading-6" key={i}>{line}</p>)}
      </div>
      <button type="button" className="font-semibold text-violet-800" onClick={async()=>{
        try { await navigator.clipboard.writeText(lines.join('\n\n')); setStatus('Texte copié. Relisez-le avant diffusion.'); }
        catch { setStatus('Copie indisponible. Sélectionnez le texte ci-dessus.'); }
      }}>Copier le texte</button>
    </div>
  </section>;
}
