"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createPosAction, updatePosAction } from "@/app/actions/org";

type Pos = { id: string; name: string; code: string | null; address: string | null; phone: string | null; active: boolean; agents: number; operations: number };
type Draft = { name: string; code: string; address: string; phone: string };
const empty: Draft = { name: "", code: "", address: "", phone: "" };

export function PosManager({ items }: { items: Pos[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(empty);
  const [pending, start] = useTransition();

  function open(p?: Pos) {
    setEditing(p ? p.id : "new");
    setDraft(p ? { name: p.name, code: p.code ?? "", address: p.address ?? "", phone: p.phone ?? "" } : empty);
  }
  function save() {
    start(async () => {
      const r = editing === "new" ? await createPosAction(draft) : await updatePosAction(editing!, draft);
      if (!r.ok) return void toast.error(r.error);
      toast.success(editing === "new" ? "Point de vente créé avec sa caisse et ses puces" : "Point de vente modifié");
      setEditing(null);
      router.refresh();
    });
  }
  function toggle(p: Pos) {
    start(async () => {
      const r = await updatePosAction(p.id, { name: p.name, code: p.code, address: p.address, phone: p.phone, active: !p.active });
      if (!r.ok) return void toast.error(r.error);
      toast.success(p.active ? "Point de vente désactivé (historique conservé)" : "Point de vente réactivé");
      router.refresh();
    });
  }

  const form = (
    <div className="grid gap-3 rounded-xl bg-muted p-4 sm:grid-cols-2">
      {(
        [
          ["name", "Nom", "Ex. Kiosque Marché"],
          ["code", "Code (facultatif)", "Ex. PDV-02"],
          ["address", "Adresse (facultatif)", "Quartier, ville"],
          ["phone", "Téléphone (facultatif)", "Ex. 07 00 00 00 00"],
        ] as const
      ).map(([k, label, ph]) => (
        <div key={k} className="space-y-1">
          <Label htmlFor={`pos-${k}`}>{label}</Label>
          <Input id={`pos-${k}`} value={draft[k]} placeholder={ph} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="h-11 bg-card" />
        </div>
      ))}
      <div className="flex gap-2 sm:col-span-2">
        <Button className="h-11 flex-1" disabled={pending || draft.name.trim().length < 2} onClick={save}>
          Enregistrer
        </Button>
        <Button variant="outline" className="h-11" onClick={() => setEditing(null)}>
          Fermer
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <ul className="grid gap-4 xl:grid-cols-2">
        {items.map((p) => (
          <li key={p.id} className="panel space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-accent text-primary">
                <Store className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {p.name} {p.code && <span className="text-xs text-muted-foreground">· {p.code}</span>}
                  {!p.active && <span className="ml-2 rounded bg-muted px-1.5 text-[11px] text-muted-foreground uppercase">Désactivé</span>}
                </div>
                <div className="text-xs text-muted-foreground">
                  {[p.address, p.phone].filter(Boolean).join(" · ") || "—"} · {p.agents} agent(s) · {p.operations} opération(s)
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => open(p)}>
                Modifier
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => toggle(p)}>
                {p.active ? "Désactiver" : "Réactiver"}
              </Button>
            </div>
            {editing === p.id && form}
          </li>
        ))}
      </ul>
      {editing === "new" ? (
        form
      ) : (
        <Button className="h-12 px-5 max-sm:w-full" onClick={() => open()}>
          <Plus /> Ajouter un point de vente
        </Button>
      )}
      <p className="max-w-[75ch] text-xs text-muted-foreground">
        Un point de vente ne se supprime jamais : il se désactive (ses opérations restent dans l&apos;historique). Pour le désactiver, ses caisses doivent être vides
        et aucun agent ne doit y être affecté.
      </p>
    </div>
  );
}
