import { requireContext } from "@/lib/tenancy/context";
import { publishedArticles, ticketsForOrg } from "@/lib/help/data";
import { HelpCenter } from "./help-center";

export const metadata = { title: "Centre d'aide" };

export default async function HelpPage() {
  const ctx = await requireContext();
  const [articles, tickets] = await Promise.all([publishedArticles(), ticketsForOrg(ctx.orgId)]);
  return (
    <HelpCenter
      articles={articles}
      tickets={tickets.map((t) => ({ ...t, created_at: new Date(t.created_at).toISOString(), updated_at: new Date(t.updated_at).toISOString() }))}
      whatsapp={process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? null}
    />
  );
}
