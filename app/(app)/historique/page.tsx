import Link from "next/link";
import { ChevronDown, FileSpreadsheet, FileText, Printer, Search } from "lucide-react";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { PosScope } from "@/components/pos-scope";
import { MetricStrip, PageHeader, Panel } from "@/components/shell/page";
import { db, getPersons, getServices } from "@/lib/data";
import { searchOperations } from "@/lib/ledger/queries";
import { parseOperationFilters } from "@/lib/filters";
import { PeriodFilter } from "@/components/period-filter";
import { OperationList } from "@/components/operation-list";
import { formatAmount } from "@/lib/domain/money";
import { TYPE_LABELS } from "@/lib/domain/operations";

export const metadata = { title: "Historique" };
const PAGE = 50;

export default async function HistoryPage({ searchParams }: PageProps<"/historique">) {
  const ctx = await requireContext();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const { filters, period } = parseOperationFilters(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const allowAll = can(ctx.role, "pos.all") && !ctx.posLocked;
  const personal = can(ctx.role, "personal.manage");
  // Par défaut : tout l'historique pour un responsable, son PDV pour un agent.
  const posId = scopePos(ctx, sp.pos ?? (allowAll ? "all" : undefined));
  if (!personal) filters.scope = "pdv";
  const [result, services, persons] = await Promise.all([
    searchOperations(db, ctx.orgId, { ...filters, posId, limit: PAGE, offset: (page - 1) * PAGE }),
    getServices(ctx.orgId, true),
    personal ? getPersons(ctx.orgId, true) : Promise.resolve([]),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]);
  const pages = Math.max(1, Math.ceil(result.total.count / PAGE));
  const moreActive = [sp.scope, sp.service, sp.person, sp.min, sp.max].filter(Boolean).length;
  const link = "inline-flex h-11 items-center gap-2 rounded-xl bg-card px-3.5 text-sm font-semibold shadow-sm ring-1 ring-border transition-colors hover:bg-accent";

  return (
    <div className="space-y-5">
      <PageHeader title="Historique" help="reference-operateur" description={`Toutes les opérations · ${period.label}`}>
        <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
        <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} withAll />
      </PageHeader>

      <MetricStrip
        items={[
          { label: "Opérations", value: result.total.count.toLocaleString("fr-FR") },
          { label: "Montant transactionnel", value: formatAmount(result.total.volume), hint: "Opérations validées" },
          { label: "Frais perçus", value: formatAmount(result.total.fees) },
          { label: "Commissions", value: formatAmount(result.total.commissions) },
        ]}
      />

      <Panel flush>
        <form className="space-y-3 border-b p-3 sm:p-4">
          {(["period", "from", "to", "pos"] as const).map((k) => sp[k] && <input key={k} type="hidden" name={k} value={sp[k]} />)}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_12rem_11rem_auto]">
            <label className="relative col-span-2 lg:col-span-1">
              <span className="sr-only">Rechercher</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input name="q" defaultValue={sp.q} placeholder="Référence, client, opérateur, motif…" className="field pl-10" />
            </label>
            <select name="type" aria-label="Type d'opération" defaultValue={sp.type ?? ""} className="field">
              <option value="">Tous les types</option>
              {Object.entries(TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select name="status" aria-label="Statut" defaultValue={sp.status ?? ""} className="field">
              <option value="">Tous les statuts</option>
              <option value="validated">Validées</option>
              <option value="voided">Annulées</option>
            </select>
            <button className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary/90 col-span-2 lg:col-span-1">Filtrer</button>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <details open={moreActive > 0} className="group min-w-0 open:w-full">
              <summary className="inline-flex min-h-9 list-none items-center gap-1.5 rounded-lg text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /> Plus de filtres{moreActive > 0 ? ` (${moreActive})` : ""}
              </summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <select name="service" aria-label="Opérateur" defaultValue={sp.service ?? ""} className="field">
                  <option value="">Tous les opérateurs</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                {personal && (
                  <select name="scope" aria-label="Périmètre" defaultValue={sp.scope ?? ""} className="field">
                    <option value="">PDV, gestion et interne</option>
                    <option value="pdv">Point de vente</option>
                    <option value="personal">Caisse de gestion</option>
                    <option value="internal">Interne (transferts, ouvertures…)</option>
                  </select>
                )}
                {personal && (
                  <select name="person" aria-label="Personne" defaultValue={sp.person ?? ""} className="field">
                    <option value="">Toutes les personnes</option>
                    {persons.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                )}
                <div className="flex gap-2">
                  <input name="min" aria-label="Montant minimum" defaultValue={sp.min} placeholder="Montant min." inputMode="numeric" className="field" />
                  <input name="max" aria-label="Montant maximum" defaultValue={sp.max} placeholder="Max." inputMode="numeric" className="field" />
                </div>
              </div>
            </details>
            {can(ctx.role, "report.export") && (
              <div className="flex flex-wrap gap-2">
                <a href={`/api/export?format=xlsx&${qs}`} className={link}><FileSpreadsheet className="size-[18px] text-success" aria-hidden /> Excel</a>
                <a href={`/api/export?format=pdf&${qs}`} className={link}><FileText className="size-[18px] text-danger" aria-hidden /> PDF</a>
                <a href={`/api/export?format=pdf&print=1&${qs}`} target="_blank" className={link}><Printer className="size-[18px] text-muted-foreground" aria-hidden /> Imprimer</a>
              </div>
            )}
          </div>
        </form>

        <OperationList items={result.items} showPos={!posId && ctx.poses.length > 1} empty="Aucune opération pour ces critères" />

        {pages > 1 && (
          <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t px-4 py-3 text-sm sm:px-5">
            <span className="text-muted-foreground">Page {page} sur {pages}</span>
            <span className="flex gap-2">
              {page > 1 && <Link className={link} href={`?${qs}&page=${page - 1}`}>Précédent</Link>}
              {page < pages && <Link className={link} href={`?${qs}&page=${page + 1}`}>Suivant</Link>}
            </span>
          </nav>
        )}
      </Panel>
    </div>
  );
}
