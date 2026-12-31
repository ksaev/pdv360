import { Search, Users } from "lucide-react";
import { EmptyState, MetricStrip, PageHeader, Panel } from "@/components/shell/page";
import Link from "next/link";
import { requireContext } from "@/lib/tenancy/context";
import { db, getPersons, listCommitments } from "@/lib/data";
import { formatAmount } from "@/lib/domain/money";
import { PersonCreateForm } from "./person-form";

export const metadata = { title: "Personnes et dettes" };

export default async function PersonsPage({ searchParams }: PageProps<"/personnes">) {
  const ctx = await requireContext("personal.manage");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const showArchived = sp.archives === "1";
  const [persons, commitments] = await Promise.all([getPersons(ctx.orgId, showArchived), listCommitments(db, ctx.orgId, { openOnly: true })]);
  const q = (sp.q ?? "").toLowerCase().trim();
  const list = persons
    .filter((p) => (showArchived ? p.archived : true))
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.phone ?? "").includes(q))
    .map((p) => {
      const mine = commitments.filter((c) => c.person_id === p.id);
      return {
        ...p,
        toCollect: mine.filter((c) => c.direction === "receivable").reduce((s, c) => s + c.remaining, 0),
        toRepay: mine.filter((c) => c.direction === "payable").reduce((s, c) => s + c.remaining, 0),
      };
    })
    .sort((a, b) => b.toCollect + b.toRepay - (a.toCollect + a.toRepay) || a.name.localeCompare(b.name));
  const totalCollect = list.reduce((s, p) => s + p.toCollect, 0);
  const totalRepay = list.reduce((s, p) => s + p.toRepay, 0);

  return (
    <div className="space-y-5">
      <PageHeader title="Personnes et dettes" description="Qui vous doit de l'argent, et à qui vous en devez." />
      <MetricStrip
        items={[
          { label: "À récupérer", value: formatAmount(totalCollect), tone: "positive" },
          { label: "À rembourser", value: formatAmount(totalRepay), tone: totalRepay > 0 ? "negative" : "default" },
        ]}
      />
      <PersonCreateForm />
      <Panel flush>
        <form className="border-b p-3 sm:p-4">
          <label className="relative block">
            <span className="sr-only">Rechercher une personne</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input name="q" defaultValue={sp.q} placeholder="Nom ou téléphone…" className="field pl-10" />
          </label>
          {showArchived && <input type="hidden" name="archives" value="1" />}
        </form>
      <ul className="divide-y">
        {list.length === 0 && <li><EmptyState icon={Users} title={q ? "Aucun résultat" : "Aucune personne"}>{q ? "Vérifiez le nom ou le numéro." : "Créez une fiche pour suivre une avance ou une dette."}</EmptyState></li>}
        {list.map((p) => (
          <li key={p.id}>
            <Link href={`/personnes/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-accent font-semibold text-accent-foreground">{p.name.slice(0, 1).toUpperCase()}</div>
                <div className="min-w-0">
                  <div className="truncate font-semibold">{p.name}</div>
                  <div className="text-xs text-muted-foreground">{p.phone ?? "—"}</div>
                </div>
              </div>
              <div className="text-right text-sm">
                {p.toCollect > 0 && <div className="amount font-bold text-success">+{formatAmount(p.toCollect)}</div>}
                {p.toRepay > 0 && <div className="amount font-bold text-danger">−{formatAmount(p.toRepay)}</div>}
                {p.toCollect === 0 && p.toRepay === 0 && <div className="text-xs text-muted-foreground">Soldé</div>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      </Panel>
      <Link href={showArchived ? "/personnes" : "/personnes?archives=1"} className="text-sm text-muted-foreground underline">
        {showArchived ? "Voir les fiches actives" : "Voir les fiches archivées"}
      </Link>
    </div>
  );
}
