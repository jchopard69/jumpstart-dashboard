/**
 * Score History — persist and query JumpStart Score snapshots
 */

import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { JumpStartScore } from "./scoring";

/**
 * Save a score snapshot for a tenant (upsert — one per day)
 */
export async function saveScoreSnapshot(
  tenantId: string,
  score: JumpStartScore,
  periodDays: number
): Promise<void> {
  const supabase = createSupabaseServiceClient();
  const today = new Date().toISOString().slice(0, 10);

  const { error } = await supabase.from("score_snapshots").upsert(
    {
      tenant_id: tenantId,
      snapshot_date: today,
      global_score: score.global,
      grade: score.grade,
      sub_scores: score.subScores.map(pillar => ({
        ...pillar, version: score.version,
        isStrength: pillar.key === score.strength.key,
        isPrimaryLever: pillar.key === score.primaryLever.key && pillar.score < 100,
      })),
      period_days: periodDays,
    },
    { onConflict: "tenant_id,snapshot_date" }
  );

  if (error) {
    console.error("[score-history] Failed to save snapshot:", error.message);
  }
}

export type ScoreSnapshotRow = {
  version: string;
  variation: number | null;
  period_days: number;
  snapshot_date: string;
  global_score: number;
  grade: string;
  sub_scores: Array<{ key: string; label: string; value: number; weight: number; version?: string; contribution?: number; isStrength?: boolean; isPrimaryLever?: boolean }>;
};

/**
 * Fetch score history for a tenant (last N months)
 */
export async function fetchScoreHistory(
  tenantId: string,
  months: number = 6
): Promise<ScoreSnapshotRow[]> {
  const supabase = createSupabaseServiceClient();
  const since = new Date();
  since.setMonth(since.getMonth() - months);

  const { data, error } = await supabase
    .from("score_snapshots")
    .select("snapshot_date,global_score,grade,period_days,sub_scores")
    .eq("tenant_id", tenantId)
    .gte("snapshot_date", since.toISOString().slice(0, 10))
    .order("snapshot_date", { ascending: true });

  if (error) {
    console.error("[score-history] Failed to fetch history:", error.message);
    return [];
  }

  const rows = (data ?? []) as Omit<ScoreSnapshotRow, "version" | "variation">[];
  const versionOf = (row: typeof rows[number]) => row.sub_scores?.[0]?.version ?? "v1";
  return rows.map((row, index) => {
    const previous = rows[index - 1];
    const version = versionOf(row);
    const comparable = previous && versionOf(previous) === version && previous.period_days === row.period_days;
    return { ...row, version, variation: comparable ? row.global_score - previous.global_score : null };
  });
}
