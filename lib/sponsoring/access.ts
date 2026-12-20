import { cookies } from "next/headers";
import { authorize } from "@/lib/assistant/access";
import { getUserTenants } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function sponsoringAccess(requested?: string) {
  const client = createSupabaseServerClient();
  const active = cookies().get("active_tenant_id")?.value;
  const access = await authorize(client, requested ?? active, getUserTenants);
  if (access.status !== 200) return access;
  if (access.profile.role !== "agency_admin") {
    const current = active ?? access.profile.tenant_id ?? (await getUserTenants(access.profile.id))[0]?.id;
    if (access.tenantId !== current) return { status: 403 } as const;
  }
  return { ...access, client };
}
