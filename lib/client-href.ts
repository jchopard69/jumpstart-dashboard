export function clientHref(href: string, pathname: string, search: Pick<URLSearchParams, "get">) {
  if (!href.startsWith("/client/")) return href;
  const keys = ["tenantId"];
  if (pathname === "/client/dashboard" && href === "/client/intelligence") {
    keys.push("from", "to", "preset", "platform", "accountId");
  }
  const query = new URLSearchParams();
  for (const key of keys) {
    const value = search.get(key)?.trim();
    if (value) query.set(key, value);
  }
  return query.size ? href + "?" + query : href;
}
