import { z } from "zod";
import { sponsoringAccess } from "@/lib/sponsoring/access";

const term = z.string().trim().min(2).max(120).regex(/[\p{L}\p{N}].*[\p{L}\p{N}]/u);
const terms = z.array(term).max(50).default([]);
const create = z.object({
  name: term, aliases: terms, hashtags: terms,
  target_posts: z.number().int().nonnegative().max(2147483647).nullish(),
  target_impressions: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullish(),
  cpm_eur: z.number().nonnegative().max(99999999.99).multipleOf(0.01).default(12)
}).strict();
const remove = z.object({ id: z.string().uuid() }).strict();
const fail = (status: number, error: string) => Response.json({ error }, { status });

async function mutate(request: Request) {
  const requested = new URL(request.url).searchParams.get("tenantId") ?? undefined;
  if (requested !== undefined && !z.string().uuid().safeParse(requested).success) return fail(400, "Espace invalide.");
  const access = await sponsoringAccess(requested);
  if (access.status === 200 && access.tenantId !== requested) return fail(403, "Espace invalide.");
  if (access.status !== 200) return fail(access.status, "Accès refusé.");
  const input = (request.method === "DELETE" ? remove : create).safeParse(await request.json().catch(() => null));
  if (!input.success) return fail(400, "Vérifiez les objectifs, le CPM et les termes (2 à 120 caractères, 50 par liste).");
  const { client, tenantId } = access;
  const table = client.from("sponsors");
  const deleting = "id" in input.data;
  const query = "id" in input.data
    ? table.delete().eq("tenant_id", tenantId).eq("id", input.data.id)
    : table.insert({ ...input.data, tenant_id: tenantId });
  const { data, error } = await query.select("id").maybeSingle();
  if (error) return fail(500, "Modification impossible. Vérifiez la disponibilité du module.");
  if (!data) return fail(404, "Partenaire introuvable.");
  return Response.json(data, { status: deleting ? 200 : 201 });
}

export { mutate as POST, mutate as DELETE };
