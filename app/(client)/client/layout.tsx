import Image from "next/image";
import { getSessionProfile, requireClientAccess, getUserTenants } from "@/lib/auth";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toaster";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NavLink } from "@/components/layout/nav-link";
import { TenantSwitcher } from "@/components/layout/tenant-switcher";
import { ClientSwitcher, type ClientInfo } from "@/components/admin/client-switcher";
import { AdminClientContext } from "@/components/layout/admin-client-context";
import { ClientPulseCard } from "@/components/layout/client-pulse-card";
import { fetchClientPulse } from "@/lib/client-pulse";
import type { Platform, SyncStatus } from "@/lib/types";
import { cookies } from "next/headers";

const TENANT_COOKIE = "active_tenant_id";

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const profile = await getSessionProfile();
  if (profile.role !== "agency_admin") {
    await requireClientAccess(profile);
  }

  async function signOut() {
    "use server";
    const client = createSupabaseServerClient();
    await client.auth.signOut();
  }

  const isAdmin = profile.role === "agency_admin";

  const tenants = isAdmin ? [] : await getUserTenants(profile.id);
  const cookieStore = cookies();
  const cookieTenantId = cookieStore.get(TENANT_COOKIE)?.value;
  const currentTenantId = cookieTenantId && tenants.some((t) => t.id === cookieTenantId)
    ? cookieTenantId
    : profile.tenant_id ?? tenants[0]?.id ?? "";
  const currentTenant = tenants.find((tenant) => tenant.id === currentTenantId);
  const isDemoTenant = Boolean(currentTenant?.is_demo);
  const clientPulse = !isAdmin && currentTenantId ? await fetchClientPulse(currentTenantId) : null;

  // Fetch enriched tenant data for admin ClientSwitcher
  let clientsData: ClientInfo[] = [];
  if (isAdmin) {
    const supabase = createSupabaseServiceClient();
    const [{ data: allTenants }, { data: accounts }, { data: syncLogs }] = await Promise.all([
      supabase.from("tenants").select("id,name,slug,is_active").eq("is_active", true).order("name"),
      supabase.from("social_accounts").select("tenant_id,platform"),
      supabase.from("sync_logs").select("tenant_id,status,started_at").order("started_at", { ascending: false }),
    ]);

    const platformsByTenant = new Map<string, Set<Platform>>();
    for (const acc of accounts ?? []) {
      if (!platformsByTenant.has(acc.tenant_id)) platformsByTenant.set(acc.tenant_id, new Set());
      platformsByTenant.get(acc.tenant_id)!.add(acc.platform as Platform);
    }

    const lastSyncByTenant = new Map<string, { status: SyncStatus; started_at: string }>();
    for (const log of syncLogs ?? []) {
      if (!lastSyncByTenant.has(log.tenant_id)) {
        lastSyncByTenant.set(log.tenant_id, { status: log.status as SyncStatus, started_at: log.started_at });
      }
    }

    clientsData = (allTenants ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      is_active: t.is_active,
      platforms: Array.from(platformsByTenant.get(t.id) ?? []),
      lastSyncStatus: lastSyncByTenant.get(t.id)?.status ?? null,
      lastSyncAt: lastSyncByTenant.get(t.id)?.started_at ?? null,
    }));
  }

  return (
    <Toaster>
      <div className="min-h-screen jumpstart-canvas">
        <a href="#client-main-content" className="skip-link">
          Aller au contenu principal
        </a>
        <div className="relative">
          <div className="relative flex min-h-screen">
            {/* Desktop Sidebar */}
            <aside className="jumpstart-navigation sticky top-0 hidden h-screen w-64 flex-col gap-6 px-4 py-6 xl:flex">
              <div className="jumpstart-sidebar flex h-full flex-col justify-between p-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="jumpstart-brand-mark" aria-hidden="true">J</div>
                    <div>
                      <p className="jumpstart-brand-text">JumpStart</p>
                      <p className="jumpstart-brand-subtitle">Studio</p>
                    </div>
                    <span className="jumpstart-role-badge rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em]">
                      Client
                    </span>
                    {isDemoTenant && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-100">
                        Mode démo
                      </span>
                    )}
                  </div>
                  <p className="mt-3 section-label">Votre espace de pilotage</p>
                  {tenants.length > 1 && (
                    <div className="mt-4">
                      <TenantSwitcher tenants={tenants} currentTenantId={currentTenantId} />
                    </div>
                  )}
                  <nav className="mt-6 flex flex-col gap-2 text-sm" aria-label="Navigation client">
                    <NavLink href="/client/dashboard">Bilan social media</NavLink>
                    {!isAdmin && !isDemoTenant && <NavLink href="/client/idees">Idées & suivi</NavLink>}
                    <NavLink href="/client/strategy">Stratégie JumpStart</NavLink>
                    <NavLink href="/client/demographics">Audience</NavLink>
                    <NavLink href="/client/veille">Veille</NavLink>
                    <NavLink href="/client/intelligence">Intelligence</NavLink>
                    <NavLink href="/client/collaboration">Ma collaboration</NavLink>
                    <NavLink href="/client/sponsoring">Sponsoring</NavLink>
                    <NavLink href="/client/reports">Rapports</NavLink>
                    {isAdmin && <NavLink href="/admin">Admin</NavLink>}
                  </nav>
                  {!isAdmin && <ClientPulseCard pulse={clientPulse} tenantId={currentTenantId} />}
                  {isAdmin && clientsData.length > 0 && (
                    <div className="mt-6 border-t border-border/50 pt-5">
                      <p className="mb-2 section-label">Changer de client</p>
                      <ClientSwitcher clients={clientsData} currentTenantId={currentTenantId ?? undefined} compact />
                    </div>
                  )}
                </div>
                <form action={signOut}>
                  <Button variant="outline" className="sidebar-signout w-full" type="submit">
                    Déconnexion
                  </Button>
                </form>
              </div>
            </aside>

            <div className="min-w-0 flex-1">
              {/* Mobile Header */}
              <header className="sticky top-0 z-30 border-b border-deep bg-deep text-white mobile-bar xl:hidden">
                <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
                  <div className="flex items-center gap-3">
                    <MobileNav isAdmin={isAdmin} signOutAction={signOut} pulse={clientPulse} />
                    <Image src="/jumpstart-logo.png" alt="JumpStart Studio" width={100} height={24} priority />
                  </div>
                  <div className="flex items-center gap-2">
                    {tenants.length > 1 && (
                      <TenantSwitcher tenants={tenants} currentTenantId={currentTenantId} />
                    )}
                    <span className="rounded-full border border-primary/15 bg-white/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white">
                      Client
                    </span>
                    {isDemoTenant && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-100">
                        Mode démo
                      </span>
                    )}
                  </div>
                </div>
                {isAdmin && clientsData.length > 0 && (
                  <div className="px-4 pb-3">
                    <ClientSwitcher clients={clientsData} currentTenantId={currentTenantId} compact />
                  </div>
                )}
              </header>

              <main id="client-main-content" className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 sm:py-10" tabIndex={-1}>
                {isAdmin && clientsData.length > 0 && <AdminClientContext clients={clientsData} />}
                {children}
              </main>
            </div>
          </div>
        </div>
      </div>
    </Toaster>
  );
}
