import { redirect } from "next/navigation";

export default function AssistantPage({ searchParams }: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) value.forEach(item => params.append(key, item));
    else if (value !== undefined) params.append(key, value);
  }
  const query = params.toString();
  redirect(query ? `/client/intelligence?${query}` : "/client/intelligence");
}
