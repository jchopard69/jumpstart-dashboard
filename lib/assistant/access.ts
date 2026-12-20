import type { Profile } from "../auth";
import type { createSupabaseServerClient } from "../supabase/server";

export async function authorize(db: ReturnType<typeof createSupabaseServerClient>, requested: string | undefined,
  tenants: (id: string) => Promise<{ id: string }[]>, cookie?: string) {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { status: 401 } as const;
  const { data } = await db.from("profiles").select("id,role,tenant_id").eq("id", user.id).single();
  const profile = data as Pick<Profile, "id" | "role" | "tenant_id"> | null;
  if (!profile || profile.id !== user.id) return { status: 403 } as const;
  if (profile.role === "agency_admin") {
    const { data: active, error } = await db.from("tenants").select("id,name")
      .eq("is_active", true).order("is_demo").order("name").order("id");
    if (error) throw error;
    const tenant = [requested, cookie, profile.tenant_id]
      .map(id => active?.find(row => row.id === id)).find(Boolean) ?? active?.[0];
    if (!tenant) return { status: 403 } as const;
    return { status: 200, profile, tenantId: tenant.id as string, name: tenant.name } as const;
  }
  const ids = (await tenants(user.id)).map(t => t.id);
  const tenantId = requested || (cookie && ids.includes(cookie) ? cookie : profile.tenant_id ?? ids[0]);
  if (!tenantId || !ids.includes(tenantId)) return { status: 403 } as const;
  const { data: tenant } = await db.from("tenants").select("id,name").eq("id", tenantId).eq("is_active", true).maybeSingle();
  if (tenant?.id !== tenantId) return { status: 403 } as const;
  return { status: 200, profile, tenantId, name: tenant.name } as const;
}
