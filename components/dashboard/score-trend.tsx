"use client";

import { Card } from "@/components/ui/card";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import type { ScoreSnapshotRow } from "@/lib/score-history";

type ScoreTrendProps = {
  history: ScoreSnapshotRow[];
};

const gradeColors: Record<string, string> = {
  "A+": "#10b981", "A": "#10b981",
  "B+": "#3b82f6", "B": "#3b82f6",
  "C+": "#f59e0b", "C": "#f59e0b",
  "D": "#f43f5e",
};

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function getSubScoreColor(value: number): string {
  if (value >= 70) return "#10b981";
  if (value >= 50) return "#3b82f6";
  if (value >= 30) return "#f59e0b";
  return "#f43f5e";
}

function CustomTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const data = payload[0].payload;
  const subScores: ScoreSnapshotRow["sub_scores"] | undefined = data.sub_scores;
  return (
    <div className="rounded-xl border border-border/60 bg-white px-3.5 py-2.5 shadow-soft text-xs min-w-[160px]">
      <p className="font-medium">{formatDate(data.snapshot_date)}</p>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-2xl font-bold font-display tabular-nums">{data.global_score} · {data.version}</span>
        <span
          className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white"
          style={{ backgroundColor: gradeColors[data.grade] ?? "#8b5cf6" }}
        >
          {data.grade}
        </span>
      </div>
      {subScores && subScores.length > 0 && (
        <div className="mt-2 pt-2 border-t border-border/40 space-y-1">
          {subScores.map((sub) => (
            <div key={sub.key} className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">{sub.label} · {sub.weight * (data.version === "v1" ? 100 : 1)} % · {(sub.contribution ?? sub.value * sub.weight).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} pts</span>
              <span className="font-semibold tabular-nums" style={{ color: getSubScoreColor(sub.value) }}>
                {Math.round(sub.value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SnapshotDetails({ snapshot }: { snapshot: ScoreSnapshotRow }) {
  const strength = snapshot.sub_scores?.find(p => p.isStrength);
  const lever = snapshot.sub_scores?.find(p => p.isPrimaryLever);
  if (!strength) return null;
  return <details className="my-3 text-xs">
    <summary className="cursor-pointer">Point fort · {strength.label} | Levier principal · {lever?.label ?? "Aucun"}</summary>
    {snapshot.sub_scores.map(p => <p key={p.key} className="mt-1">
      {p.label} · {Math.round(p.value)}/100 · poids {p.weight} % · {p.contribution?.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} pts
    </p>)}
  </details>;
}

export function ScoreTrend({ history }: ScoreTrendProps) {
  if (history.length === 0) return null;

  if (history.length === 1) {
    const snap = history[0];
    return (
      <Card className="card-surface p-6 fade-in-up">
        <div className="flex items-center gap-2 mb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/15 bg-primary/5">
            <svg className="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
            </svg>
          </div>
          <div>
            <h2 className="section-title">Évolution du score</h2>
            <p className="text-xs text-muted-foreground">Score JumpStart · {snap.version}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 mb-3">
          <span className="text-3xl font-bold font-display tabular-nums">{snap.global_score}</span>
          <span
            className="rounded-full px-2 py-0.5 text-xs font-semibold text-white"
            style={{ backgroundColor: gradeColors[snap.grade] ?? "#8b5cf6" }}
          >
            {snap.grade}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Premier relevé, l&apos;historique se construira avec les prochaines synchronisations.
        </p>
        <SnapshotDetails snapshot={snap} />
      </Card>
    );
  }

  const last = history[history.length - 1];
  const delta = last.variation;

  return (
    <Card className="card-surface p-6 fade-in-up">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/15 bg-primary/5">
            <svg className="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
            </svg>
          </div>
          <div>
            <h2 className="section-title">Évolution du score</h2>
            <p className="text-xs text-muted-foreground">Score JumpStart · {last.version} · variation depuis le relevé précédent</p>
          </div>
        </div>
        {delta != null && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
              delta >= 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-rose-500/10 text-rose-600"
            }`}
          >
            {delta > 0 ? "+" : ""}{delta} pts
          </span>
        )}
      </div>

      <SnapshotDetails snapshot={last} />
      <div className="h-[180px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history} margin={{ top: 5, right: 5, bottom: 5, left: -20 }}>
            <defs>
              <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#6d4dff" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#6d4dff" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.5} />
            <XAxis
              dataKey="snapshot_date"
              tickFormatter={formatDate}
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              ticks={[0, 25, 50, 75, 100]}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="global_score"
              stroke="#8b5cf6"
              strokeWidth={2}
              fill="url(#scoreFill)"
              dot={{ r: 3, fill: "#8b5cf6", stroke: "#fff", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: "#8b5cf6", stroke: "#fff", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
