import { cookies } from "next/headers";
import { authorize } from "@/lib/assistant/access";
import { getUserTenants } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function sponsoringAccess(requested?: string) {
  const client = createSupabaseServerClient();
  const active = cookies().get("active_tenant_id")?.value;
  const access = await authorize(client, requested, getUserTenants, active);
  if (access.status !== 200) return access;
  return { ...access, client };
}
