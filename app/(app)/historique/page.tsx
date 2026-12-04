import { FileSpreadsheet, FileText } from "lucide-react";
import { requireContext, scopePos } from "@/lib/tenancy/context";
import { can } from "@/lib/tenancy/permissions";
import { PosScope } from "@/components/pos-scope";
import { PageHelp } from "@/components/help/page-help";
import { db, getPersons, getServices } from "@/lib/data";
import { searchOperations } from "@/lib/ledger/queries";
import { parseOperationFilters } from "@/lib/filters";
import { PeriodFilter } from "@/components/period-filter";
import { OperationList } from "@/components/operation-list";
import { formatAmount } from "@/lib/domain/money";
import { TYPE_LABELS } from "@/lib/domain/operations";

export const metadata = { title: "Historique et rapports" };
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
  const sel = "h-11 rounded-lg border bg-card px-3 text-sm";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">Historique <PageHelp slug="reference-operateur" /></h1>
          <p className="text-sm text-muted-foreground">{period.label}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <PosScope current={posId} poses={ctx.poses} allowAll={allowAll} />
          <PeriodFilter current={period.key} from={period.fromStr} to={period.toStr} withAll />
        </div>
      </div>

      <form className="grid gap-2 rounded-2xl bg-card p-3 ring-1 ring-border sm:grid-cols-2 lg:grid-cols-4">
        {sp.period && <input type="hidden" name="period" value={sp.period} />}
        {sp.from && <input type="hidden" name="from" value={sp.from} />}
        {sp.to && <input type="hidden" name="to" value={sp.to} />}
        {sp.pos && <input type="hidden" name="pos" value={sp.pos} />}
        <input name="q" defaultValue={sp.q} placeholder="Référence, client, téléphone, motif…" className={`${sel} lg:col-span-2`} />
        <select name="type" defaultValue={sp.type ?? ""} className={sel}>
          <option value="">Tous les types</option>
          {Object.entries(TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {personal && <select name="scope" defaultValue={sp.scope ?? ""} className={sel}>
          <option value="">PDV + personnel + interne</option>
          <option value="pdv">PDV uniquement</option>
          <option value="personal">Personnel uniquement</option>
          <option value="internal">Interne (transferts, ouvertures, ajustements)</option>
        </select>}
        <select name="service" defaultValue={sp.service ?? ""} className={sel}>
          <option value="">Tous les opérateurs</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {personal && <select name="person" defaultValue={sp.person ?? ""} className={sel}>
          <option value="">Toutes les personnes</option>
          {persons.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>}
        <div className="flex gap-2">
          <input name="min" defaultValue={sp.min} placeholder="Montant min" inputMode="numeric" className={`${sel} w-full`} />
          <input name="max" defaultValue={sp.max} placeholder="max" inputMode="numeric" className={`${sel} w-full`} />
        </div>
        <div className="flex gap-2">
          <select name="status" defaultValue={sp.status ?? ""} className={`${sel} flex-1`}>
            <option value="">Tous statuts</option>
            <option value="validated">Validées</option>
            <option value="voided">Annulées</option>
          </select>
          <button className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white">Filtrer</button>
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Opérations" value={String(result.total.count)} />
        <Kpi label="Montant transactionnel (validé)" value={formatAmount(result.total.volume)} />
        <Kpi label="Frais perçus" value={formatAmount(result.total.fees)} />
        <Kpi label="Commissions" value={formatAmount(result.total.commissions)} />
      </div>

      {can(ctx.role, "report.export") && <div className="flex flex-wrap gap-2">
        <a href={`/api/export?format=xlsx&${qs}`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-card px-4 text-sm font-semibold ring-1 ring-border hover:bg-accent">
          <FileSpreadsheet className="size-5 text-success" /> Export Excel
        </a>
        <a href={`/api/export?format=pdf&${qs}`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-card px-4 text-sm font-semibold ring-1 ring-border hover:bg-accent">
          <FileText className="size-5 text-danger" /> Export PDF
        </a>
        <a href={`/api/export?format=pdf&print=1&${qs}`} target="_blank" className="inline-flex h-11 items-center gap-2 rounded-lg bg-card px-4 text-sm font-semibold ring-1 ring-border hover:bg-accent">
          Imprimer
        </a>
      </div>}

      <OperationList items={result.items} empty="Aucune opération pour ces critères." />

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          {page > 1 && (
            <a className="rounded-lg bg-card px-3 py-2 ring-1 ring-border" href={`?${qs}&page=${page - 1}`}>
              ← Précédent
            </a>
          )}
          <span>
            Page {page} / {pages}
          </span>
          {page < pages && (
            <a className="rounded-lg bg-card px-3 py-2 ring-1 ring-border" href={`?${qs}&page=${page + 1}`}>
              Suivant →
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-card p-3 ring-1 ring-border">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="amount text-lg font-bold">{value}</div>
    </div>
  );
}
