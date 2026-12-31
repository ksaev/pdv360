"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addService, addTariffRule, addWallet, deleteTariffRule, updateBusinessName, updateService, updateWallet } from "@/app/actions/settings";
import { describeRule, type TariffRule } from "@/lib/domain/tariffs";
import { formatAmount } from "@/lib/domain/money";

type Service = { id: string; name: string; color: string; commission_settlement: "instant" | "periodic"; active: boolean };
type Wallet = { id: string; name: string; kind: string; scope: string; service_name: string | null; allow_negative: boolean; active: boolean; balance: number };

export function SettingsClient({ businessName, services, wallets, rules }: { businessName: string; services: Service[]; wallets: Wallet[]; rules: TariffRule[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg = "Enregistré") =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error((r as { error: string }).error);
      toast.success(msg);
      router.refresh();
    });

  const [bn, setBn] = useState(businessName);
  const [svc, setSvc] = useState({ name: "", color: "#2563eb", settlement: "periodic" });
  const [wal, setWal] = useState({ name: "", kind: "electronic", scope: "personal" });
  const [rule, setRule] = useState({ serviceId: services[0]?.id ?? "", operation: "deposit", kind: "commission", min: "0", max: "", mode: "fixed", value: "" });
  const sel = "field";

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <section className="panel min-w-0 xl:col-span-2 space-y-3 p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold">Établissement</h2>
        <div className="flex gap-2">
          <Input value={bn} onChange={(e) => setBn(e.target.value)} className="h-11" />
          <Button disabled={pending} className="h-11" onClick={() => run(() => updateBusinessName(bn))}>
            Enregistrer
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Le nom affiché sur les reçus se règle dans chaque modèle de reçu.</p>
      </section>

      <section className="panel min-w-0 space-y-3 p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold">Opérateurs</h2>
        <ul className="divide-y rounded-xl ring-1 ring-border">
          {services.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2 max-sm:flex-col max-sm:items-stretch">
              <span className="flex min-w-0 items-center gap-2.5 text-[15px] font-medium">
                <input type="color" defaultValue={s.color} onBlur={(e) => e.target.value !== s.color && run(() => updateService(s.id, { color: e.target.value }))} aria-label={`Couleur de ${s.name}`} className="size-8 cursor-pointer rounded-lg" />
                <span className="truncate">{s.name}</span>
                {!s.active && <span className="text-xs text-muted-foreground">(désactivé)</span>}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <select
                  aria-label={`Versement des commissions ${s.name}`}
                  value={s.commission_settlement}
                  onChange={(e) => run(() => updateService(s.id, { settlement: e.target.value }))}
                  className="field h-10 w-auto text-sm max-sm:flex-1"
                >
                  <option value="periodic">Commission différée</option>
                  <option value="instant">Commission immédiate</option>
                </select>
                <Button variant="outline" size="sm" className="h-10 px-3" disabled={pending} onClick={() => run(() => updateService(s.id, { active: !s.active }))}>
                  {s.active ? "Désactiver" : "Activer"}
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <div className="grid gap-2 sm:grid-cols-2 [&>:first-child]:sm:col-span-2 [&>:last-child]:sm:col-span-2">
          <Input placeholder="Nouvel opérateur (ex. Moov Money)" value={svc.name} onChange={(e) => setSvc({ ...svc, name: e.target.value })} className="h-11" />
          <input type="color" aria-label="Couleur du nouvel opérateur" value={svc.color} onChange={(e) => setSvc({ ...svc, color: e.target.value })} className="field cursor-pointer p-1.5" />
          <select value={svc.settlement} onChange={(e) => setSvc({ ...svc, settlement: e.target.value })} className={sel}>
            <option value="periodic">Commission différée</option>
            <option value="instant">Commission immédiate</option>
          </select>
          <Button
            disabled={pending}
            className="h-11"
            onClick={() =>
              run(async () => {
                const r = await addService(svc);
                if (r.ok) setSvc({ ...svc, name: "" });
                return r;
              }, "Opérateur ajouté avec sa puce")
            }
          >
            Ajouter
          </Button>
        </div>
      </section>

      <section className="panel min-w-0 space-y-3 p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold">Caisses et puces</h2>
        <ul className="divide-y rounded-xl ring-1 ring-border">
          {wallets.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium">{w.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {w.kind === "cash" ? "Espèces" : "Électronique"} · {w.scope === "pdv" ? "Point de vente" : "Gestion"}
                  {!w.active ? " · désactivé" : ""}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-right">
                  <span className={`amount block font-semibold ${w.balance < 0 ? "text-danger" : ""}`}>{formatAmount(w.balance)}</span>
                  <label className="inline-flex min-h-6 items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="checkbox" className="accent-[var(--primary)]" checked={w.allow_negative} onChange={(e) => run(() => updateWallet(w.id, { allowNegative: e.target.checked }))} />
                    Découvert autorisé
                  </label>
                </span>
                {!(w.scope === "pdv" && w.kind === "electronic") && (
                  <Button variant="outline" size="sm" className="h-9" disabled={pending} onClick={() => run(() => updateWallet(w.id, { active: !w.active }))}>
                    {w.active ? "Désactiver" : "Activer"}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
        <div className="grid gap-2 sm:grid-cols-2 [&>:first-child]:sm:col-span-2 [&>:last-child]:sm:col-span-2">
          <Input placeholder="Nouvelle caisse ou compte (ex. Mon compte Wave)" value={wal.name} onChange={(e) => setWal({ ...wal, name: e.target.value })} className="h-11" />
          <select value={wal.kind} onChange={(e) => setWal({ ...wal, kind: e.target.value })} className={sel}>
            <option value="electronic">Électronique</option>
            <option value="cash">Espèces</option>
          </select>
          <select value={wal.scope} onChange={(e) => setWal({ ...wal, scope: e.target.value })} className={sel}>
            <option value="personal">Personnel</option>
            <option value="pdv">PDV</option>
          </select>
          <Button
            disabled={pending}
            className="h-11"
            onClick={() =>
              run(async () => {
                const r = await addWallet(wal);
                if (r.ok) setWal({ ...wal, name: "" });
                return r;
              }, "Caisse ajoutée")
            }
          >
            Ajouter
          </Button>
        </div>
      </section>

      <section className="panel min-w-0 xl:col-span-2 space-y-3 p-4 sm:p-5">
        <div>
          <h2 className="text-[15px] font-semibold">Grille tarifaire (frais et commissions par tranche)</h2>
          <p className="text-xs text-muted-foreground">
            Pré-remplit les frais client et la commission lors de la saisie (toujours modifiables). Saisissez vos propres barèmes : aucun tarif n&apos;est inventé.
          </p>
        </div>
        {services.map((s) => {
          const list = rules.filter((r) => r.service_id === s.id);
          if (list.length === 0) return null;
          return (
            <div key={s.id}>
              <div className="mb-1 text-sm font-semibold">{s.name}</div>
              <ul className="divide-y rounded-xl text-sm ring-1 ring-border">
                {list.map((r) => (
                  <li key={r.id} className="flex items-center justify-between px-3 py-1.5">
                    <span>
                      {r.operation === "deposit" ? "Dépôt" : "Retrait"} · {r.kind === "fee" ? "Frais client" : "Commission"} · de {formatAmount(r.min_amount)} à{" "}
                      {r.max_amount === null ? "∞" : formatAmount(r.max_amount)} → <strong>{describeRule(r)}</strong>
                    </span>
                    <button aria-label="Supprimer" onClick={() => run(() => deleteTariffRule(r.id), "Règle supprimée")} className="rounded p-1 text-danger hover:bg-danger-soft">
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
          <select value={rule.serviceId} onChange={(e) => setRule({ ...rule, serviceId: e.target.value })} className={sel}>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select value={rule.operation} onChange={(e) => setRule({ ...rule, operation: e.target.value })} className={sel}>
            <option value="deposit">Dépôt</option>
            <option value="withdrawal">Retrait</option>
          </select>
          <select value={rule.kind} onChange={(e) => setRule({ ...rule, kind: e.target.value })} className={sel}>
            <option value="commission">Commission</option>
            <option value="fee">Frais client</option>
          </select>
          <Input value={rule.min} onChange={(e) => setRule({ ...rule, min: e.target.value })} placeholder="Min" inputMode="numeric" className="h-11" />
          <Input value={rule.max} onChange={(e) => setRule({ ...rule, max: e.target.value })} placeholder="Max (vide = ∞)" inputMode="numeric" className="h-11" />
          <select value={rule.mode} onChange={(e) => setRule({ ...rule, mode: e.target.value })} className={sel}>
            <option value="fixed">Montant fixe (F)</option>
            <option value="percent">Pourcentage (%)</option>
          </select>
          <Input value={rule.value} onChange={(e) => setRule({ ...rule, value: e.target.value })} placeholder={rule.mode === "fixed" ? "F" : "% ex. 0,5"} inputMode="decimal" className="h-11" />
          <Button
            disabled={pending}
            className="h-11"
            onClick={() => {
              const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
              const value = num(rule.value);
              if (!rule.value || Number.isNaN(value)) return void toast.error("Valeur invalide");
              run(
                () =>
                  addTariffRule({
                    serviceId: rule.serviceId,
                    operation: rule.operation as "deposit",
                    kind: rule.kind as "fee",
                    min: Math.round(num(rule.min || "0")),
                    max: rule.max ? Math.round(num(rule.max)) : null,
                    mode: rule.mode as "fixed",
                    value,
                  }),
                "Règle ajoutée",
              );
            }}
          >
            <Label className="sr-only">Ajouter</Label>Ajouter
          </Button>
        </div>
      </section>
    </div>
  );
}
