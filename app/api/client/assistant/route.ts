import { getUserTenants } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchDashboardAccounts, fetchDashboardData } from "@/lib/queries";
import { fetchDemographics } from "@/lib/demographics-queries";
import { authorize } from "@/lib/assistant/access";
import { buildContext } from "@/lib/assistant/context";
import { resolveEvidence } from "@/lib/assistant/evidence";
import { generateAnswer, ProviderError, selectProvider } from "@/lib/assistant/provider";
import { consumeQuota } from "@/lib/assistant/quota";
import { requestSchema } from "@/lib/assistant/schema";

export const maxDuration = 60;
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (process.env.AI_ASSISTANT_ENABLED !== "true") return fail(503, "L’assistant IA est désactivé.");
  const provider = selectProvider();
  if (!provider) return fail(503, "L’assistant est temporairement indisponible.");
  try {
    const client = createSupabaseServerClient();
    const input = requestSchema.safeParse(await request.json().catch(() => null));
    const access = await authorize(client, input.data?.tenantId, getUserTenants);
    if (access.status !== 200) return fail(access.status, "Accès à cet espace refusé.");
    if (!input.success) return fail(400, "Vérifiez la question et les filtres.");
    if (access.tenantId !== input.data.tenantId) return fail(403, "Espace invalide.");
    const { tenantId, profile } = access;
    const { question, platform, accountId, preset, from, to } = input.data;
    const scope = { client, tenantId, profile };
    const accounts = (await fetchDashboardAccounts(scope)).filter(a =>
      (platform === "all" || a.platform === platform) && (accountId === "all" || a.id === accountId));
    if (!accounts.length) return fail(400, "Aucun compte disponible pour cette sélection.");

    const save = process.env.AI_ASSISTANT_SAVE_HISTORY === "true";
    let conversationId = save ? input.data.conversationId : undefined;
    if (conversationId) {
      const { data } = await client.from("assistant_conversations").select("id")
        .eq("tenant_id", tenantId).eq("user_id", profile.id).eq("id", conversationId).maybeSingle();
      if (!data) return fail(403, "Conversation inaccessible.");
    }
    const quota = await consumeQuota(client, tenantId);
    if (!quota.allowed) return fail(429, "Quota quotidien atteint. Réessayez demain.");
    const [dashboard, audience, strategy] = await Promise.all([
      fetchDashboardData({
        ...scope, preset, from, to, platform, socialAccountId: accountId,
        platforms: Array.from(new Set(accounts.map(a => a.platform)))
      }),
      fetchDemographics(tenantId, client, accounts.map(a => a.id)),
      client.from("client_strategy_profiles")
        .select("positioning,target_audience,offer_focus,brand_voice,editorial_pillars,current_quarter_objectives,monthly_focus")
        .eq("tenant_id", tenantId).maybeSingle()
    ]);
    if (strategy.error) throw strategy.error;
    const context = buildContext(dashboard, accounts, audience, strategy.data);
    let answer;
    try {
      answer = await generateAnswer(provider, question, context);
    } catch (error) {
      if (error instanceof ProviderError && error.code === "rate_limited")
        return fail(429, "Le fournisseur IA a temporairement atteint sa limite de requêtes. Réessayez dans une minute.");
      return fail(502, "L’assistant n’a pas pu produire une réponse valide.");
    }
    const result = resolveEvidence(answer, context);
    if (save) {
      if (!conversationId) {
        const { data, error } = await client.from("assistant_conversations")
          .insert({ tenant_id: tenantId, user_id: profile.id, title: question.slice(0, 100) }).select("id").single();
        if (error) throw error;
        conversationId = data.id;
      }
      const thread = { tenant_id: tenantId, conversation_id: conversationId };
      const { error } = await client.from("assistant_messages").insert([
        { ...thread, role: "user", content: question },
        { ...thread, role: "assistant", content: result.answer, payload: result }
      ]);
      if (error) throw error;
    }
    return Response.json({ ...result, conversationId, remaining: quota.remaining });
  } catch {
    return fail(503, "Le service est temporairement indisponible.");
  }
}
