"use client";

import { useState } from "react";
import type { Answer, AssistantRequest, Evidence } from "@/lib/assistant/schema";
import { answerDeterministically, type DeterministicBrief } from "@/lib/assistant/deterministic-brief";
import { Button } from "@/components/ui/button";
import { EvidenceCards } from "./evidence-cards";

type Turn = Answer & { question: string; evidence: Evidence[]; remaining?: number; conversationId?: string };
const prompts = [
  "Quels formats tourner cette semaine ?",
  "Quels posts ont le plus engagé et pourquoi ?",
  "Synthèse prête à envoyer à ma direction",
  "Quels comptes ou données méritent une vérification ?"
];

export function AssistantChat({ scope, deterministicBrief, aiConfigured }: { deterministicBrief: DeterministicBrief; aiConfigured: boolean; scope: Omit<AssistantRequest, "question" | "conversationId"> }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(-1);
  const last = turns[turns.length - 1];

  async function ask(text: string) {
    if (busy || !text.trim()) return;
    setError("");
    if (!aiConfigured) {
      const answer = answerDeterministically(text, deterministicBrief);
      setTurns(prev => [...prev, { ...answer, question: text }]);
      setQuestion("");
      return;
    }
    setQuestion(text);
    setBusy(true);
    try {
      const response = await fetch("/api/client/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...scope, question: text, conversationId: last?.conversationId })
      });
      const data = await response.json();
      if (!response.ok || /[\u2013\u2014]|\b(?:déterministe|RLS|provider|LLM|JSON|API|fallback)\b/i.test([data.answer, data.summary, data.recommendations, data.limitations].join(" "))) {
        setTurns(prev => [...prev, { ...answerDeterministically(text, deterministicBrief), question: text, conversationId: last?.conversationId }]);
        setQuestion("");
        return;
      }
      setTurns(prev => [...prev, { ...data, question: text }]);
      setQuestion("");
    } catch { setError("Connexion impossible. Réessayez dans un instant."); }
    finally { setBusy(false); }
  }
  async function copy(turn: Turn, index: number) {
    try {
      await navigator.clipboard.writeText([turn.summary, turn.answer, ...turn.recommendations, ...turn.limitations,
      ...turn.evidence.map(e => turn.answer.includes(e.detail) ? e.url : [e.title, e.detail, e.url].filter(Boolean).join(" · "))].filter(Boolean).join("\n\n"));
      setCopied(index);
    } catch { setError("La copie est indisponible dans ce navigateur."); }
  }
  return <div className="space-y-5">
    <h2 className="text-xl font-semibold">Questions rapides et synthèses</h2>
    {!aiConfigured && <p className="text-sm text-muted-foreground">Analyses générées en direct à partir de vos performances mesurées.</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {prompts.map(prompt => <Button variant="outline" className="h-auto rounded-2xl border-slate-200/80 bg-white leading-6 shadow-sm hover:bg-teal-50 whitespace-normal justify-start p-4 text-left" key={prompt}
        disabled={busy} onClick={() => ask(prompt)}>{prompt}</Button>)}
    </div>
    <div role="log" className="space-y-5 break-words">
      {turns.map((turn, i) => <article key={i} className="space-y-4">
        <h2 className="ml-auto w-fit max-w-[90%] rounded-2xl bg-primary p-4 text-primary-foreground">{turn.question}</h2>
        <div className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <p className="font-semibold">{turn.summary}</p>
          <p className="whitespace-pre-line leading-7">{turn.answer}</p>
          {!!turn.recommendations.length && <section><h3 className="font-semibold">Actions à tester</h3>
            <ol className="list-decimal space-y-2 pl-5">{turn.recommendations.map((item, k) => <li key={k}>{item}</li>)}</ol></section>}
          {!!turn.limitations.length && <aside className="rounded-xl bg-muted p-4 text-sm">
            <h3 className="font-semibold">Limites des données</h3>
            {turn.limitations.map((item, k) => <p key={k}>{item}</p>)}</aside>}
          <EvidenceCards cards={turn.evidence} />
          <Button variant="secondary" onClick={() => copy(turn, i)}>{copied === i ? "Réponse copiée" : "Copier la réponse"}</Button>
        </div>
      </article>)}
    </div>
    {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    <form className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" onSubmit={event => { event.preventDefault(); ask(question); }}>
      <label htmlFor="question" className="font-medium">Votre question</label>
      <textarea id="question" className="w-full resize-y rounded-xl border bg-background p-3" rows={3}
        placeholder="Que puis-je améliorer sur mes prochaines publications ?" maxLength={1000} value={question}
        disabled={busy} onChange={event => setQuestion(event.target.value)} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{aiConfigured && last?.remaining != null ? "Questions restantes aujourd’hui : " + last.remaining : question.length + " / 1 000"}</span>
        <Button disabled={busy || !question.trim()}>{busy ? "Analyse en cours…" : "Envoyer"}</Button>
      </div>
    </form>
  </div>;
}
