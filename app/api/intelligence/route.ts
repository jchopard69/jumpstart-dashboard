import Anthropic from '@anthropic-ai/sdk';
import { getSessionProfile } from '@/lib/auth';
import { parseIntent, topics } from '@/lib/intelligence';
import { PLATFORM_LABELS } from '@/lib/types';

const lastCall = new Map<string, number>();
export async function POST(request: Request) {
  const { role, id } = await getSessionProfile();
  if (role !== 'agency_admin') return new Response(null, { status: 403 });
  const model = process.env.INTELLIGENCE_MODEL;
  if (!model || !process.env.ANTHROPIC_API_KEY) return new Response(null, { status: 503 });
  if (!request.headers.get('content-type')?.startsWith('application/json')) return new Response(null, {status:415});
  const body = await request.json().catch(()=>null);
  const question = body?.question;
  if (typeof question !== 'string' || !question.trim() || question.length > 300) return new Response(null, {status:400});
  const now = Date.now();
  if (now - (lastCall.get(id) ?? 0) < 4000) return new Response(null, {status:429});
  lastCall.set(id, now);
  try {
    // Classification only. No account IDs, metrics, captions or database tools.
    const client = new Anthropic({ timeout: 10000, maxRetries: 0 });
    const result = await client.messages.create({
      model, max_tokens: 120,
      system: 'Classe la demande sur la période déjà affichée. Retourne uniquement un JSON {"topic":"…","platform":"…"}. Sujets : ' +
        JSON.stringify(topics) + '. Réseaux : all ou ' + Object.keys(PLATFORM_LABELS).join(', ') +
        '. Retourne null pour autre période, plusieurs réseaux nommés, taux, prévisions, portée, revenus ou question hors périmètre. Top classe par interactions uniquement.',
      messages: [{ role: 'user', content: question }]
    });
    const block = result.content.find(b=>b.type==='text');
    const intent = block?.type === 'text' ? parseIntent(JSON.parse(block.text)) : null;
    return Response.json({ intent });
  } catch {
    return new Response(null, {status:502});
  }
}
