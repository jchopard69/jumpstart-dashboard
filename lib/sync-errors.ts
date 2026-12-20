export function errorMessage(error: unknown) {
  const e = error as { message?: string; status?: number; statusCode?: number; code?: string; name?: string };
  return [e?.status ?? e?.statusCode, e?.code, e?.name, e?.message ?? String(error)].filter(Boolean).join(" ").slice(0, 2000);
}

export function isRetryable(error: unknown) {
  const message = errorMessage(error);
  if (/\b(401|403)\b|invalid_grant|invalid_token|(?:token|auth).*expir|expir.*token|OAuthException.*190/i.test(message)) return false;
  return /\b(408|429|5\d\d)\b|rate.limit|throttl|too.many.requests|network|fetch failed|timeout|timed out|aborterror|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND/i.test(message);
}

export function backoffMs(attempt: number) {
  return Math.min(3600000, 60000 * 2 ** Math.max(0, attempt - 1));
}

export async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error("Timeout de synchronisation");
      controller.abort(error);
      reject(error);
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer!);
  }
}
