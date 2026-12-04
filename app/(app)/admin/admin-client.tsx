"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveArticle, staffReply } from "@/app/actions/help";
import { cn } from "@/lib/utils";

export type AdminArticle = {
  id: string;
  slug: string;
  title: string;
  category: string;
  kind: "article" | "faq" | "video" | "pdf";
  summary: string | null;
  body: string;
  media_url: string | null;
  context: string | null;
  published: boolean;
  sort_order: number;
  updated_at: string;
};
export type AdminTicket = {
  id: string;
  subject: string;
  category: string;
  status: "open" | "answered" | "closed";
  created_at: string;
  updated_at: string;
  org_name: string;
  user_name: string | null;
  user_email: string | null;
  messages: { body: string; from_staff: boolean; created_at: string }[];
};

const blank: Omit<AdminArticle, "id" | "updated_at"> & { id: string | null } = {
  id: null,
  slug: "",
  title: "",
  category: "Opérations",
  kind: "article",
  summary: "",
  body: "",
  media_url: "",
  context: "",
  published: true,
  sort_order: 500,
};
const STATUS_LABEL = { open: "Ouvert", answered: "Répondu", closed: "Clos" };
const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

export function AdminClient({ articles, tickets }: { articles: AdminArticle[]; tickets: AdminTicket[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"tickets" | "articles">("tickets");
  const [draft, setDraft] = useState<typeof blank | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const open = tickets.filter((t) => t.status === "open").length;

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl bg-muted p-1 text-sm font-semibold">
        {(["tickets", "articles"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={cn("h-9 rounded-lg px-4", tab === t ? "bg-card shadow-sm" : "text-muted-foreground")}>
            {t === "tickets" ? `Demandes (${open} ouverte${open > 1 ? "s" : ""})` : `Articles (${articles.length})`}
          </button>
        ))}
      </div>

      {tab === "tickets" && (
        <ul className="space-y-3">
          {tickets.length === 0 && <li className="rounded-2xl bg-card p-6 text-sm text-muted-foreground ring-1 ring-border">Aucune demande.</li>}
          {tickets.map((t) => (
            <li key={t.id} className="space-y-2 rounded-2xl bg-card p-4 ring-1 ring-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">{t.subject}</div>
                  <div className="text-xs text-muted-foreground">
                    {t.org_name} · {t.user_name ?? "—"} ({t.user_email ?? "—"}) · {t.category} · {fmt(t.created_at)}
                  </div>
                </div>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", t.status === "open" ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground")}>
                  {STATUS_LABEL[t.status]}
                </span>
              </div>
              <ol className="space-y-1.5">
                {t.messages.map((m, i) => (
                  <li key={i} className={cn("rounded-xl px-3 py-2 text-sm whitespace-pre-wrap", m.from_staff ? "ml-6 bg-accent" : "mr-6 bg-muted")}>
                    {m.body}
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {m.from_staff ? "KSTA GROUP" : "Client"} · {fmt(m.created_at)}
                    </div>
                  </li>
                ))}
              </ol>
              {t.status !== "closed" && (
                <div className="space-y-2">
                  <Textarea
                    value={replies[t.id] ?? ""}
                    onChange={(e) => setReplies({ ...replies, [t.id]: e.target.value })}
                    placeholder="Réponse (vérifiée) au client…"
                    rows={3}
                  />
                  <div className="flex gap-2">
                    {(["answered", "closed"] as const).map((st) => (
                      <Button
                        key={st}
                        variant={st === "answered" ? "default" : "outline"}
                        disabled={pending || (replies[t.id] ?? "").trim().length < 2}
                        onClick={() =>
                          start(async () => {
                            const r = await staffReply(t.id, replies[t.id] ?? "", st);
                            if (!r.ok) return void toast.error(r.error);
                            setReplies({ ...replies, [t.id]: "" });
                            toast.success("Réponse envoyée");
                            router.refresh();
                          })
                        }
                      >
                        {st === "answered" ? "Répondre" : "Répondre et clore"}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === "articles" && (
        <div className="space-y-3">
          {draft ? (
            <div className="grid gap-3 rounded-2xl bg-card p-4 ring-1 ring-border sm:grid-cols-2">
              {(
                [
                  ["title", "Titre"],
                  ["slug", "Identifiant (URL)"],
                  ["category", "Catégorie"],
                  ["context", "Écran concerné (ex. /express)"],
                  ["media_url", "Lien vidéo / PDF (https)"],
                  ["summary", "Résumé"],
                ] as const
              ).map(([k, l]) => (
                <div key={k} className="space-y-1">
                  <Label htmlFor={`a-${k}`}>{l}</Label>
                  <Input id={`a-${k}`} value={(draft[k] as string | null) ?? ""} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="h-10" />
                </div>
              ))}
              <div className="space-y-1">
                <Label htmlFor="a-kind">Type</Label>
                <select id="a-kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as AdminArticle["kind"] })} className="h-10 w-full rounded-lg border bg-card px-3 text-sm">
                  <option value="article">Article</option>
                  <option value="faq">FAQ</option>
                  <option value="video">Vidéo</option>
                  <option value="pdf">Guide PDF</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="a-order">Ordre</Label>
                <Input id="a-order" type="number" value={draft.sort_order} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) || 0 })} className="h-10" />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="a-body">Contenu (texte validé ; utilisé tel quel par l&apos;assistant)</Label>
                <Textarea id="a-body" rows={12} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={draft.published} onChange={(e) => setDraft({ ...draft, published: e.target.checked })} className="size-4" /> Publié
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <Button
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await saveArticle({ ...draft, summary: draft.summary || null });
                      if (!r.ok) return void toast.error(r.error);
                      toast.success("Article enregistré");
                      setDraft(null);
                      router.refresh();
                    })
                  }
                >
                  Enregistrer
                </Button>
                <Button variant="outline" onClick={() => setDraft(null)}>
                  Fermer
                </Button>
              </div>
            </div>
          ) : (
            <Button onClick={() => setDraft(blank)}>Nouvel article</Button>
          )}
          <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
            {articles.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => setDraft({ ...a })} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-muted/50">
                  <span>
                    <strong>{a.title}</strong> <span className="text-muted-foreground">· {a.category} · {a.kind}</span>
                    {!a.published && <span className="ml-2 rounded bg-muted px-1.5 text-[11px] uppercase">Brouillon</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{fmt(a.updated_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
