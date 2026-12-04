import { requireContext } from "@/lib/tenancy/context";
import { db, getPersons, listCommitments, walletBalances } from "@/lib/data";
import { loadCorrection } from "@/lib/correction";
import { formatAmount } from "@/lib/domain/money";
import { CaisseForm, type CaisseDefaults, type PersoType } from "./caisse-form";

export const metadata = { title: "Caisse de gestion" };

const TYPES: PersoType[] = ["received", "given", "expense", "advance", "repayment", "transfer_for_other"];

export default async function CaissePage({ searchParams }: PageProps<"/caisse">) {
  const ctx = await requireContext("personal.manage");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const [wallets, persons, commitments, correction] = await Promise.all([
    walletBalances(db, ctx.orgId),
    getPersons(ctx.orgId),
    listCommitments(db, ctx.orgId, { openOnly: true }),
    sp.replaces ? loadCorrection(ctx.orgId, sp.replaces) : Promise.resolve(null),
  ]);
  const personal = wallets.filter((w) => w.scope === "personal");
  const type = TYPES.includes(sp.op as PersoType) ? (sp.op as PersoType) : undefined;
  const defaults: CaisseDefaults =
    correction && TYPES.includes(correction.type as PersoType)
      ? {
          type: correction.type as PersoType,
          amount: correction.amount,
          walletId: correction.wallet_id ?? undefined,
          personId: correction.person_id ?? undefined,
          commitmentId: correction.commitment_id ?? undefined,
          category: correction.category ?? undefined,
          motive: correction.motive ?? undefined,
          notes: correction.notes ?? undefined,
          createCommitment: correction.type !== "advance" && Boolean(correction.created_commitment),
          replacesId: correction.id,
          replacesRef: correction.reference,
        }
      : { type, personId: sp.person, commitmentId: sp.commitment };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Caisse de gestion</h1>
          <p className="text-sm text-muted-foreground">Avances, dettes, dépenses et mouvements hors guichet · strictement séparée des caisses des points de vente</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {personal.map((w) => (
            <div key={w.id} className="rounded-xl bg-card px-3 py-1.5 text-sm ring-1 ring-border">
              {w.name} : <strong className="amount">{formatAmount(w.balance)}</strong>
            </div>
          ))}
        </div>
      </div>
      {personal.length === 0 ? (
        <p className="rounded-xl bg-card p-6 text-sm ring-1 ring-border">Aucune caisse de gestion active. Ajoutez-en une dans « Caisses & puces ».</p>
      ) : (
        <CaisseForm
          key={defaults.replacesId ?? `${type}-${sp.person ?? ""}-${sp.commitment ?? ""}`}
          wallets={personal}
          persons={persons}
          commitments={commitments}
          defaults={defaults}
        />
      )}
    </div>
  );
}
