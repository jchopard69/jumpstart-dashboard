import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Les deux menus ouvrent Intelligence et l’ancienne page redirige avec les filtres", () => {
  const layout = readFileSync("app/(client)/client/layout.tsx", "utf8");
  const mobile = readFileSync("components/layout/mobile-nav.tsx", "utf8");
  assert.ok(layout.includes('href="/client/intelligence">Intelligence</NavLink>'));
  assert.ok(mobile.includes('href: "/client/intelligence", label: "Intelligence"'));
  assert.ok(!(layout + mobile).includes("/client/assistant"));
  const legacy = readFileSync("app/(client)/client/assistant/page.tsx", "utf8");
  assert.ok(legacy.includes("Object.entries(searchParams)"));
  assert.ok(legacy.includes('redirect(query ? `/client/intelligence?${query}` : "/client/intelligence")'));
});
