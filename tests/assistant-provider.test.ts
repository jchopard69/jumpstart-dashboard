import { test } from "node:test";
import assert from "node:assert/strict";
import { selectProvider, generateAnswer } from "../lib/assistant/provider";

test("Le mode automatique privilégie Gemini puis OpenAI puis Anthropic", () => {
  assert.equal(selectProvider({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "b" })?.provider, "gemini");
  assert.equal(selectProvider({ GEMINI_API_KEY: " ", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "b" })?.provider, "openai");
  assert.equal(selectProvider({ ANTHROPIC_API_KEY: "a" })?.model, "claude-sonnet-4-6");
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

const context = { period: [], reference: [], evidence: [], incomplete: [] };
const answer = { answer: "Analyse", summary: "Bilan", recommendations: [], limitations: [], evidenceIds: ["p1"] };
const gemini = selectProvider({ GEMINI_API_KEY: "g" })!;

test("Le mode prioritaire et les modèles spécifiques remplacent les anciens réglages", () => {
  const env = { GEMINI_API_KEY: "g", OPENAI_API_KEY: "o", AI_ASSISTANT_PROVIDER: "openai" };
  assert.equal(selectProvider(env)?.model, "gpt-4.1-mini");
  assert.equal(selectProvider({ ...env, AI_PROVIDER: "auto" })?.model, "gemini-2.5-flash");
  assert.equal(selectProvider({ ...env, AI_PROVIDER: "anthropic" }), null);
  assert.equal(selectProvider({ ...env, AI_PROVIDER: "gemini", GEMINI_MODEL: "pro", AI_ASSISTANT_MODEL: "ancien" })?.model, "pro");
});

test("Gemini reçoit les instructions et restitue les citations avec ou sans balises", async () => {
  for (const fenced of [true, false]) {
    const json = JSON.stringify(answer);
    const raw = fenced ? "```json\n" + json + "\n```" : json;
    const result = await generateAnswer(gemini, "Question", context, async (url, init) => {
      assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
      assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "g");
      const body = JSON.parse(String(init?.body));
      assert.match(body.systemInstruction.parts[0].text, /evidenceIds/);
      assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), { question: "Question", context });
      assert.deepEqual(body.generationConfig, { responseMimeType: "application/json", maxOutputTokens: 4000, temperature: 0.2 });
      const parts = [{ text: raw.slice(0, 15) }, { text: raw.slice(15) }];
      return Response.json({ candidates: [{ content: { parts } }] });
    });
    assert.deepEqual(result, answer);
  }
});

test("Gemini distingue le quota et les erreurs d’accès", async () => {
  for (const status of [429, 401, 403]) {
    await assert.rejects(generateAnswer(gemini, "Question", context, async () => new Response(null, { status })),
      { code: status === 429 ? "rate_limited" : "auth_error", status });
  }
});

test("Gemini refuse les réponses vides, bloquées, mal formées ou incomplètes", async () => {
  for (const data of [
    { candidates: [] },
    { candidates: [{ finishReason: "SAFETY", content: { parts: [{ text: JSON.stringify(answer) }] } }] },
    ...["", "abc", "{}"].map(text => ({ candidates: [{ content: { parts: [{ text }] } }] }))
  ]) {
    await assert.rejects(generateAnswer(gemini, "Question", context, async () => Response.json(data)), { code: "invalid_response" });
  }
});

test("Une API compatible OpenAI reçoit max_tokens et une URL normalisée", async () => {
  const config = selectProvider({ OPENAI_API_KEY: "o", OPENAI_BASE_URL: "https://example.org/v1/", OPENAI_MODEL: "local" })!;
  const result = await generateAnswer(config, "Question", context, async (url, init) => {
    assert.equal(url, "https://example.org/v1/chat/completions");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "local");
    assert.equal(body.max_tokens, 4000);
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  });
  assert.deepEqual(result, answer);
});
