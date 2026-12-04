"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createPerson, updatePerson, setPersonArchived } from "@/app/actions/persons";

export function PersonCreateForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <Button onClick={() => setOpen(true)} className="h-12">
        <UserPlus /> Nouvelle personne
      </Button>
    );
  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = await createPerson(fd);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Fiche créée");
          router.push(`/personnes/${r.id}`);
        })
      }
      className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-border sm:grid-cols-[1fr_1fr_auto]"
    >
      <Input name="name" required placeholder="Nom" className="h-12 text-base" autoFocus />
      <Input name="phone" placeholder="Téléphone (facultatif)" inputMode="tel" className="h-12 text-base" />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="h-12">
          Créer
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)} className="h-12">
          Fermer
        </Button>
      </div>
    </form>
  );
}

export function PersonEditForm({ id, name, phone, notes, archived }: { id: string; name: string; phone: string | null; notes: string | null; archived: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = await updatePerson(id, fd);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Fiche mise à jour");
          router.refresh();
        })
      }
      className="grid gap-3 sm:grid-cols-2"
    >
      <Input name="name" defaultValue={name} required className="h-11" />
      <Input name="phone" defaultValue={phone ?? ""} placeholder="Téléphone" className="h-11" />
      <Textarea name="notes" defaultValue={notes ?? ""} placeholder="Notes" className="sm:col-span-2" rows={2} />
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          Enregistrer
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setPersonArchived(id, !archived);
              router.refresh();
            })
          }
        >
          {archived ? "Réactiver la fiche" : "Archiver la fiche"}
        </Button>
      </div>
    </form>
  );
}
