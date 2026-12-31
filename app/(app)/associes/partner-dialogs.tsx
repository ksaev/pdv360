"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link2, Settings2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { closePartnerAction, createPartnerAction, renewPartnerLinkAction, updatePartnerAction } from "@/app/actions/partners";
import { ShareLink } from "./share-link";

const inviteMessage = (url: string) => `Bonjour, je te propose de suivre nos envois d'argent ensemble sur PDV 360. Chacun confirme, et on voit le même solde. Ouvre ce lien pour rejoindre : ${url}`;

function Fields({ name, phone }: { name?: string; phone?: string | null }) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="partner-name">Nom de l&apos;associé</Label>
        <Input id="partner-name" name="name" required minLength={2} maxLength={80} defaultValue={name} placeholder="Ex. Koffi" autoComplete="off" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="partner-phone">WhatsApp (facultatif)</Label>
        <Input id="partner-phone" name="phone" type="tel" maxLength={40} defaultValue={phone ?? ""} placeholder="+225 07 00 00 00 00" autoComplete="off" />
      </div>
    </>
  );
}

export function AddPartner({ label = "Ajouter un associé", className = "h-11 px-4" }: { label?: string; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<{ id: string; link: string; name: string; phone: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button className={className} onClick={() => (setDone(null), setOpen(true))}>
        <UserPlus className="size-[18px]" /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-5 p-5 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">{done ? `Invitez ${done.name}` : "Ajouter un associé"}</DialogTitle>
            <DialogDescription>
              {done ? "Votre associé ouvre ce lien, crée son compte, et peut confirmer vos mouvements. Le lien sert une fois et reste valable 14 jours." : "Vous aurez un compte commun, visible par vous deux seulement."}
            </DialogDescription>
          </DialogHeader>
          {done ? (
            <>
              <ShareLink url={done.link} phone={done.phone} message={inviteMessage(done.link)} />
              <Button variant="ghost" className="h-11" onClick={() => (setOpen(false), router.push(`/associes/${done.id}`))}>
                Ouvrir le compte
              </Button>
            </>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const name = String(fd.get("name")).trim();
                const phone = String(fd.get("phone")).trim();
                start(async () => {
                  const r = await createPartnerAction({ name, phone });
                  if (!r.ok) return void toast.error(r.error);
                  setDone({ id: r.id, link: r.link, name, phone });
                });
              }}
            >
              <Fields />
              <Button type="submit" className="h-12 w-full text-base" disabled={pending}>
                {pending ? "Création…" : "Créer le compte et le lien"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Tant que l'associé n'a pas rejoint : (re)générer le lien. */
export function InviteAgain({ id, name, phone }: { id: string; name: string; phone: string | null }) {
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (link) return <ShareLink url={link} phone={phone} message={inviteMessage(link)} />;
  return (
    <Button
      className="h-11 px-4"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await renewPartnerLinkAction(id);
          if (!r.ok) return void toast.error(r.error);
          setLink(r.link);
        })
      }
    >
      <Link2 /> {pending ? "Création du lien…" : `Créer un lien pour ${name}`}
    </Button>
  );
}

export function PartnerSettings({ id, name, phone, closable }: { id: string; name: string; phone: string | null; closable: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="outline" className="h-11 px-3" onClick={() => setOpen(true)}>
        <Settings2 /> Modifier
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-5 p-5 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Compte avec {name}</DialogTitle>
            <DialogDescription>Ce nom et ce numéro ne sont visibles que chez vous.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              start(async () => {
                const r = await updatePartnerAction(id, { name: String(fd.get("name")), phone: String(fd.get("phone")) });
                if (!r.ok) return void toast.error(r.error);
                toast.success("Modifié");
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <Fields name={name} phone={phone} />
            <Button type="submit" className="h-12 w-full" disabled={pending}>Enregistrer</Button>
          </form>
          <div className="space-y-2 border-t pt-4">
            <p className="text-sm text-muted-foreground">
              {closable ? "Le compte est soldé. Le clore empêche tout nouveau mouvement ; l'historique reste consultable." : "Le compte pourra être clos quand il sera soldé et que rien n'attendra de réponse."}
            </p>
            <Button
              variant="outline"
              className="h-11 w-full"
              disabled={pending || !closable}
              onClick={() =>
                start(async () => {
                  const r = await closePartnerAction(id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Compte clos");
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              Clore le compte
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
