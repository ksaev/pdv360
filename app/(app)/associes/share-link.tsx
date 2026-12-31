"use client";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { whatsappUrl } from "./labels";

/** Envoi d'un lien : WhatsApp d'abord, copie en secours. */
export function ShareLink({ url, phone, message, label = "WhatsApp" }: { url: string; phone: string | null; message: string; label?: string }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <a
        href={whatsappUrl(phone, message)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90"
      >
        <MessageCircle className="size-[18px]" aria-hidden /> {label}
      </a>
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Lien copié"), () => toast.error("Copie impossible sur cet appareil"))}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border bg-card px-4 font-semibold hover:bg-muted"
      >
        <Copy className="size-[18px]" aria-hidden /> Copier le lien
      </button>
    </div>
  );
}
