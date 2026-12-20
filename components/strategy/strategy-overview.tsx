import type { ClientStrategySnapshot } from "@/lib/client-strategy";
import type { StrategyFrame } from "@/lib/strategy-auto-frame";

const card = "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6";
const badge = "inline-block rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-900";
const owners = { jumpstart: "JumpStart", client: "Client", shared: "Partagé" };
const statuses = { recommended: "À faire", planned: "À faire", in_progress: "En cours", done: "Fait", paused: "En pause" };

export function StrategyOverview({ name, admin, tenantId, frame, snapshot }: {
  name: string; admin: boolean; tenantId: string; frame: StrategyFrame; snapshot: ClientStrategySnapshot;
}) {
  const { profile, actionItems } = snapshot;
  const actions = actionItems.length ? actionItems.map(a => ({
    title: a.title, owner: owners[a.owner], status: statuses[a.status],
    due: a.due_date ? a.due_date.split("-").reverse().join("/") : "Date à fixer",
    result: a.expected_impact || "À préciser", reason: a.rationale,
  })) : frame.actions.map(([title, owner, due, result]) => ({ title, owner, due, result, status: "À faire", reason: null }));

  return <div className="space-y-9 break-words text-sm leading-6 text-slate-700 [overflow-wrap:anywhere]">
    <header className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="section-label">Stratégie · {name}</p>
        <span className={badge}>{profile ? "Stratégie personnalisée" : "Proposition JumpStart"}</span>
        {admin && <a className="font-medium underline underline-offset-4 sm:ml-auto" href={`/admin/clients/${tenantId}#strategy`}>Modifier la stratégie et les actions</a>}
      </div>
      <h1 className="max-w-3xl text-2xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{frame.cap}</h1>
      {profile?.target_audience && <p>Public visé · {profile.target_audience}</p>}
    </header>
    <section className="space-y-4">
      <h2 className="text-xl font-semibold text-slate-950">Objectifs du trimestre</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {frame.goals.map((goal,i) => <article className={card} key={i}>
          <span className={badge}>{i < frame.savedGoals ? "Inscrit au plan" : "À valider"}</span>
          <span className="ml-3 text-xs">Fin du trimestre</span>
          <h3 className="mt-3 text-lg font-medium text-slate-950">{goal}</h3>
        </article>)}
      </div>
    </section>
    <section className="space-y-4">
      <h2 className="text-xl font-semibold text-slate-950">Piliers éditoriaux</h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {frame.pillars.map((pillar,i) => <li key={i} className={card}>
          <span className="mb-2 block font-semibold text-teal-700">0{i+1}</span>{pillar}
        </li>)}
      </ol>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl bg-slate-900 p-5 text-white"><h3 className="mb-2 font-semibold">Ce qu’on pousse ce mois-ci</h3>{frame.push}</div>
        <div className="rounded-2xl bg-teal-50 p-5 text-teal-950"><h3 className="mb-2 font-semibold">Ce qu’on teste ce mois-ci</h3>{frame.test}</div>
      </div>
      <div className={card}>
        <h3 className="mb-3 font-semibold">Rythme conseillé par semaine</h3>
        {!frame.cadence.length && <p>Connectez un compte pour adapter le calendrier à chaque réseau.</p>}
        {frame.cadence.map(c => <div key={c.network} className="grid gap-1 border-t py-3 sm:grid-cols-[8rem_1fr_1fr]">
          <strong className="capitalize">{c.network}</strong>{c.rhythm}
          <div className="text-teal-800">{c.slots.map((slot,i) => <p key={i}>{slot}</p>)}</div>
        </div>)}
      </div>
    </section>
    <section className="space-y-4">
      <h2 className="text-xl font-semibold text-slate-950">Feuille de route sur 30 jours</h2>
      {!actionItems.length && <p>Quatre propositions à valider ensemble en réunion.</p>}
      <ol className="space-y-3">{actions.map((a,i) => <li key={i} className={card + " grid gap-3 md:grid-cols-[12rem_1fr]"}>
        <div><span className={badge}>{a.status}</span><p className="mt-2 font-medium">{a.owner} · {a.due}</p></div>
        <div><h3 className="text-base font-semibold text-slate-950">{a.title}</h3>
          {a.reason && <p>{a.reason}</p>}
          <p className="mt-2 text-slate-600">Résultat attendu · {a.result}</p>
        </div>
      </li>)}</ol>
    </section>
  </div>;
}
