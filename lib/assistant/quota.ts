import type { createSupabaseServerClient } from "../supabase/server";
import { z } from "zod";

export async function consumeQuota(db: Pick<ReturnType<typeof createSupabaseServerClient>, "rpc">, tenantId: string,
  limit = Number(process.env.AI_ASSISTANT_DAILY_LIMIT || 25)) {
  const { data, error } = await db.rpc("consume_assistant_quota", {
    p_tenant_id: tenantId, p_limit: z.number().int().min(0).max(2147483647).parse(limit)
  });
  if (error) throw new Error("Quota indisponible.");
  return z.object({ allowed: z.boolean(), remaining: z.number().int().nonnegative() }).parse(data?.[0]);
}
