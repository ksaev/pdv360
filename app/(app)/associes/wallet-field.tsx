"use client";
import { Label } from "@/components/ui/label";
import { formatAmount } from "@/lib/domain/money";

export type WalletOption = { id: string; name: string; kind: "cash" | "electronic"; service: string | null; pos: string | null; active: boolean; balance: number };

export const walletsFor = (wallets: WalletOption[], channel: "cash" | "uv" | null, operator: string | null) =>
  wallets.filter((w) => (channel === "cash" ? w.kind === "cash" : w.kind === "electronic" && (!w.service || !operator || w.service === operator)));

/**
 * Caisse proposée : celle du point de vente affiché, chez le même opérateur.
 * `need` : somme à sortir. Si le solde ne suffit pas, rien n'est proposé (cas d'un associé dont les caisses sont encore vides).
 */
export const suggestedWallet = (wallets: WalletOption[], channel: "cash" | "uv" | null, operator: string | null, need = 0) =>
  walletsFor(wallets, channel, operator).find((w) => w.active && w.balance >= need && (channel === "cash" || w.service === operator))?.id ?? "";

export function WalletField({ id, incoming, options, value, onChange }: { id: string; incoming: boolean; options: WalletOption[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{incoming ? "Où est entré l'argent chez vous ?" : "D'où est sorti l'argent chez vous ?"}</Label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="field">
        {options.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
            {w.pos ? ` (${w.pos})` : ""} : {formatAmount(w.balance)}
          </option>
        ))}
        <option value="">Ne pas modifier mes caisses</option>
      </select>
      <p className="text-xs text-muted-foreground">
        {value === "" ? "Les soldes de vos caisses ne bougeront pas. Seul le compte commun sera mis à jour." : "Le solde de cette caisse sera mis à jour. Votre associé ne voit pas ce choix."}
      </p>
    </div>
  );
}
