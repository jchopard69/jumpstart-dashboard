import { test } from "node:test";
import assert from "node:assert/strict";
import { consumeQuota } from "../lib/assistant/quota";

test("Le quota passe à zéro puis refuse la demande suivante", async () => {
  let count = 0;
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      assert.equal(name, "consume_assistant_quota");
      assert.deepEqual(args, { p_tenant_id: "A", p_limit: 2 });
      const allowed = count < 2;
      if (allowed) count++;
      return { data: [{ allowed, remaining: 2 - count }] };
    }
  } as unknown as Parameters<typeof consumeQuota>[0];
  assert.deepEqual(await consumeQuota(db, "A", 2), { allowed: true, remaining: 1 });
  assert.deepEqual(await consumeQuota(db, "A", 2), { allowed: true, remaining: 0 });
  assert.deepEqual(await consumeQuota(db, "A", 2), { allowed: false, remaining: 0 });
});
test("Une erreur de quota bloque la requête", async () => {
  const db = { rpc: async () => ({ error: "indisponible" }) } as unknown as Parameters<typeof consumeQuota>[0];
  await assert.rejects(consumeQuota(db, "A"), /Quota indisponible/);
});
