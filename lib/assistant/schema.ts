import { z } from "zod";

export const filters = z.object({
  preset: z.preprocess(v => v === "" ? undefined : v, z.enum(["last_7_days", "last_30_days", "last_90_days", "last_365_days", "this_month", "last_month", "custom"]).default("last_month")),
  platform: z.preprocess(v => v === "" ? undefined : v, z.enum(["all", "youtube", "instagram", "facebook", "twitter", "linkedin", "tiktok"]).default("all")),
  accountId: z.preprocess(v => v === "" ? undefined : v, z.union([z.literal("all"), z.string().uuid()]).default("all")),
  from: z.preprocess(v => v === "" ? undefined : v, z.string().date().optional()),
  to: z.preprocess(v => v === "" ? undefined : v, z.string().date().optional())
});
export const requestSchema = filters.extend({
  tenantId: z.string().uuid(),
  question: z.string().trim().min(1).max(1000),
  conversationId: z.string().uuid().optional()
}).strict().refine(({ preset, from, to }) => preset !== "custom" ||
  (from && to && from <= to && Date.parse(to) - Date.parse(from) < 366 * 86400000));

const item = z.string().trim().min(1).max(2000);
export const responseSchema = z.object({
  answer: item, summary: item, recommendations: z.array(item).max(6),
  limitations: z.array(item).max(10), evidenceIds: z.array(z.string().max(150)).max(20)
}).strict();
export type AssistantRequest = z.infer<typeof requestSchema>;
export type Answer = z.infer<typeof responseSchema>;
export type Evidence = { id: string; title: string; detail: string; date?: string; url?: string };
