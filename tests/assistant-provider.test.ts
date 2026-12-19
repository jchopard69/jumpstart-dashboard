import { test } from "node:test";
import assert from "node:assert/strict";
import { selectProvider, generateAnswer } from "../lib/assistant/provider";

test("Le mode automatique privilégie Anthropic puis OpenAI", () => {
  assert.equal(selectProvider({ ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "b" })?.provider, "anthropic");
  assert.equal(selectProvider({ OPENAI_API_KEY: "b" })?.provider, "openai");
  assert.equal(selectProvider({}), null);
  assert.equal(selectProvider({ AI_ASSISTANT_PROVIDER: "anthropic", OPENAI_API_KEY: "b" }), null);
});
test("Le fournisseur et le modèle explicites sont utilisés et le JSON est validé", async t => {
  const config = selectProvider({ AI_ASSISTANT_PROVIDER: "openai", AI_ASSISTANT_MODEL: "test", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "b" })!;
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    assert.equal(JSON.parse(String(options.body)).model, "test");
    return Response.json({ choices: [{ message: { content: '{"answer":"incomplet"}' } }] });
  });
  assert.equal(config.provider, "openai");
  await assert.rejects(generateAnswer(config, "Question", { period: [], reference: [], evidence: [], incomplete: [] }), { name: "ZodError" });
});
