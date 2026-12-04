"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createTemplate } from "@/app/actions/templates";

export function NewTemplateButton({ kind, fromId, label = "Nouveau" }: { kind: string; fromId?: string; label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await createTemplate(kind, fromId ?? null);
          if (!r.ok) return void toast.error(r.error);
          router.push(`/recus/modeles/${r.id}`);
        })
      }
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-primary hover:bg-accent"
    >
      <Plus className="size-4" /> {label}
    </button>
  );
}
