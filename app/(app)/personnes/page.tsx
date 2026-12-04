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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Personnes et dettes</h1>
          <p className="text-sm text-muted-foreground">
            À récupérer : <strong className="amount text-success">{formatAmount(totalCollect)}</strong> · À rembourser :{" "}
            <strong className="amount text-danger">{formatAmount(totalRepay)}</strong>
          </p>
        </div>
        <form className="flex gap-2">
          <input name="q" defaultValue={sp.q} placeholder="Rechercher…" className="h-11 rounded-lg border bg-card px-3" />
          {showArchived && <input type="hidden" name="archives" value="1" />}
        </form>
      </div>
      <PersonCreateForm />
      <ul className="divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-border">
        {list.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">Aucune personne.</li>}
        {list.map((p) => (
          <li key={p.id}>
            <Link href={`/personnes/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-navy font-bold text-white">{p.name.slice(0, 1).toUpperCase()}</div>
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
      <Link href={showArchived ? "/personnes" : "/personnes?archives=1"} className="text-sm text-muted-foreground underline">
        {showArchived ? "Voir les fiches actives" : "Voir les fiches archivées"}
      </Link>
    </div>
  );
}
