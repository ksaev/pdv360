"use client";
// Centre d'aide + PDV 360 Assistant. Les articles sont embarqués dans la page : recherche,
// FAQ, assistant et formulaire de demande fonctionnent hors connexion.
import { useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Bot, BookOpen, CirclePlay, FileText, LifeBuoy, MessageCircle, PlayCircle, Search, Send, Ticket, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { startTour } from "@/components/tour/guided-tour";
import { assistantAnswer, searchArticles, type HelpArticle } from "@/lib/help/search";
import { enqueue, syncNow, useSyncState } from "@/lib/offline/sync";
import { OutboxList } from "@/components/offline/outbox-list";
import { replyTicket } from "@/app/actions/help";
import { cn } from "@/lib/utils";

type TicketRow = { id: string; subject: string; category: string; status: string; created_at: string; messages: { body: string; from_staff: boolean; created_at: string }[] };

const KIND_ICON = { article: BookOpen, faq: MessageCircle, video: CirclePlay, pdf: FileText } as const;
const STATUS = { open: "En cours", answered: "Répondu", closed: "Clos" } as Record<string, string>;

function Body({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-[15px] leading-relaxed">
      {text.split(/\n\n+/).map((p, i) => (
        <p key={i} className="whitespace-pre-line">
          {p}
        </p>
      ))}
    </div>
  );
}

type Msg = { role: "user" | "assistant"; text: string; article?: HelpArticle; unknown?: boolean };

function Assistant({ articles, onOpen, onTicket }: { articles: HelpArticle[]; onOpen: (slug: string) => void; onTicket: (q: string) => void }) {
  const [q, setQ] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  function ask(e: React.FormEvent) {
    e.preventDefault();
    const question = q.trim();
    if (question.length < 3) return;
    const a = assistantAnswer(articles, question);
    setMsgs((m) => [
      ...m,
      { role: "user", text: question },
      a.kind === "answer"
        ? { role: "assistant", text: a.excerpt, article: a.article }
        : {
            role: "assistant",
            unknown: true,
            text: "Je n'ai pas trouvé de réponse validée à cette question dans la documentation PDV 360. Je préfère ne pas improviser : un conseiller KSTA GROUP peut vous répondre.",
          },
    ]);
    setQ("");
  }
  const lastUser = [...msgs].reverse().find((m) => m.role === "user")?.text ?? "";
  return (
    <section className="rounded-2xl bg-card ring-1 ring-border" aria-labelledby="assistant-title">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <Bot className="size-5 text-primary" />
        <h2 id="assistant-title" className="font-bold">
          PDV 360 Assistant
        </h2>
        <span className="ml-auto text-[11px] text-muted-foreground">Répond uniquement à partir de la documentation validée</span>
      </div>
      <div className="max-h-80 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {msgs.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Posez une question, par exemple : « comment ajouter une référence opérateur ? », « que faire si une opération est à vérifier ? ». L&apos;assistant ne
            peut ni modifier une opération ou un solde, ni vérifier un transfert auprès d&apos;un opérateur.
          </p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cn("max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm", m.role === "user" ? "ml-auto bg-primary text-white" : "bg-muted")}>
            <p className="whitespace-pre-line">{m.text}</p>
            {m.article && (
              <button type="button" onClick={() => onOpen(m.article!.slug)} className="mt-2 text-xs font-semibold text-primary underline">
                Source : {m.article.title}
              </button>
            )}
            {m.unknown && (
              <button type="button" onClick={() => onTicket(lastUser)} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary underline">
                <UserRound className="size-3.5" /> Transmettre à un conseiller
              </button>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={ask} className="flex gap-2 border-t p-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Votre question…" className="h-11" aria-label="Question à l'assistant" />
        <button type="submit" className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-white" aria-label="Envoyer">
          <Send className="size-4" />
        </button>
      </form>
    </section>
  );
}

function TicketForm({ initialSubject, onSent }: { initialSubject: string; onSent: () => void }) {
  const sync = useSyncState();
  const [subject, setSubject] = useState(initialSubject);
  const [category, setCategory] = useState("question");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (subject.trim().length < 3 || message.trim().length < 5) return toast.error("Précisez l'objet et le message");
    setBusy(true);
    try {
      await enqueue({
        kind: "ticket",
        posId: null,
        payload: { subject: subject.trim(), category, message: message.trim(), context: { page: location.pathname, userAgent: navigator.userAgent.slice(0, 200) } },
        summary: null,
      });
      void syncNow("enqueue");
      toast.success(sync.online ? "Demande envoyée à l'assistance" : "Demande enregistrée : elle sera envoyée au retour de la connexion");
      setMessage("");
      onSent();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-card p-4 ring-1 ring-border" id="ticket">
      <h2 className="flex items-center gap-2 font-bold">
        <Ticket className="size-5 text-primary" /> Contacter l&apos;assistance
      </h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <div className="space-y-1.5">
          <Label htmlFor="t-subject">Objet</Label>
          <Input id="t-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="t-cat">Catégorie</Label>
          <select id="t-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm">
            <option value="question">Question</option>
            <option value="incident">Incident</option>
            <option value="facturation">Facturation</option>
            <option value="suggestion">Suggestion</option>
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="t-msg">Message</Label>
        <Textarea id="t-msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} placeholder="Décrivez la situation (écran, opération concernée, message d'erreur…)" />
      </div>
      <button type="submit" disabled={busy} className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-white disabled:opacity-60">
        <Send className="size-4" /> Envoyer {sync.online ? "" : "(hors connexion)"}
      </button>
    </form>
  );
}

function TicketThread({ t }: { t: TicketRow }) {
  const [reply, setReply] = useState("");
  const [pending, start] = useTransition();
  return (
    <details className="rounded-xl bg-card ring-1 ring-border">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm">
        <span className="font-semibold">{t.subject}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", t.status === "answered" ? "bg-success-soft text-success" : t.status === "closed" ? "bg-muted text-muted-foreground" : "bg-accent text-primary")}>
          {STATUS[t.status] ?? t.status}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString("fr-FR")}</span>
      </summary>
      <div className="space-y-2 border-t p-4">
        {t.messages.map((m, i) => (
          <div key={i} className={cn("rounded-xl px-3 py-2 text-sm", m.from_staff ? "bg-accent" : "bg-muted")}>
            <div className="mb-0.5 text-[11px] font-semibold text-muted-foreground">
              {m.from_staff ? "Assistance KSTA GROUP" : "Vous"} · {new Date(m.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
            </div>
            <p className="whitespace-pre-line">{m.body}</p>
          </div>
        ))}
        {t.status !== "closed" && (
          <div className="flex gap-2">
            <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Ajouter un message" className="h-10" />
            <button
              type="button"
              disabled={pending || reply.trim().length < 2}
              onClick={() =>
                start(async () => {
                  const r = await replyTicket(t.id, reply);
                  if (!r.ok) toast.error(r.error);
                  else setReply("");
                })
              }
              className="h-10 rounded-lg bg-primary px-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              Envoyer
            </button>
          </div>
        )}
      </div>
    </details>
  );
}

export function HelpCenter({ articles, tickets, whatsapp }: { articles: HelpArticle[]; tickets: TicketRow[]; whatsapp: string | null }) {
  const [q, setQ] = useState("");
  const params = useSearchParams();
  const [open, setOpen] = useState<string | null>(() => params.get("a"));
  const [ticketSubject, setTicketSubject] = useState("");
  const [sentCount, setSentCount] = useState(0);


  const results = useMemo(() => (q.trim().length >= 2 ? searchArticles(articles, q, 10).map((r) => r.a) : null), [q, articles]);
  const byCat = useMemo(() => {
    const m = new Map<string, HelpArticle[]>();
    for (const a of articles) m.set(a.category, [...(m.get(a.category) ?? []), a]);
    return [...m.entries()];
  }, [articles]);
  const article = open ? articles.find((a) => a.slug === open) : null;

  function openArticle(slug: string | null) {
    setOpen(slug);
    const url = new URL(location.href);
    if (slug) url.searchParams.set("a", slug);
    else url.searchParams.delete("a");
    history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  }

  function toTicket(subject: string) {
    setTicketSubject(subject.slice(0, 150));
    openArticle(null);
    setTimeout(() => document.getElementById("ticket")?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  if (article) {
    const Icon = KIND_ICON[article.kind];
    return (
      <article className="mx-auto max-w-3xl space-y-4">
        <button type="button" onClick={() => openArticle(null)} className="inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-primary">
          <ArrowLeft className="size-4" /> Centre d&apos;aide
        </button>
        <div className="rounded-2xl bg-card p-5 ring-1 ring-border md:p-8">
          <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <Icon className="size-4" /> {article.category}
          </div>
          <h1 className="text-2xl font-bold">{article.title}</h1>
          {article.summary && <p className="mt-1 text-muted-foreground">{article.summary}</p>}
          {article.media_url && article.kind === "video" && (
            <a href={article.media_url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-white">
              <PlayCircle className="size-5" /> Voir la vidéo
            </a>
          )}
          {article.media_url && article.kind === "pdf" && (
            <a href={article.media_url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-white">
              <FileText className="size-5" /> Ouvrir le guide PDF
            </a>
          )}
          <div className="mt-5">
            <Body text={article.body} />
          </div>
        </div>
        <div className="rounded-2xl bg-muted p-4 text-sm">
          Cet article ne répond pas à votre question ?{" "}
          <button type="button" className="font-semibold text-primary underline" onClick={() => toTicket(article.title)}>
            Contactez l&apos;assistance
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">Centre d&apos;aide</h1>
          <p className="text-sm text-muted-foreground">Guides, questions fréquentes, assistant et contact avec KSTA GROUP — disponible hors connexion.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={startTour} className="inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold ring-1 ring-border hover:bg-muted">
            <PlayCircle className="size-4" /> Relancer la visite guidée
          </button>
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#1f8f4e] px-4 text-sm font-semibold text-white"
            >
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          )}
        </div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher : dépôt, commission, hors connexion, reçu…" className="h-14 rounded-2xl pl-12 text-base" aria-label="Rechercher dans l'aide" />
      </div>

      {results ? (
        <section aria-label="Résultats">
          {results.length === 0 ? (
            <p className="rounded-2xl bg-card p-5 text-sm text-muted-foreground ring-1 ring-border">
              Aucun article ne correspond.{" "}
              <button type="button" className="font-semibold text-primary underline" onClick={() => toTicket(q)}>
                Poser la question à l&apos;assistance
              </button>
            </p>
          ) : (
            <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
              {results.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => openArticle(a.slug)} className="block w-full px-4 py-3 text-left hover:bg-muted">
                    <div className="font-semibold">{a.title}</div>
                    {a.summary && <div className="text-sm text-muted-foreground">{a.summary}</div>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-5">
            {byCat.map(([cat, list]) => (
              <section key={cat}>
                <h2 className="mb-2 text-sm font-bold tracking-wide text-muted-foreground uppercase">{cat}</h2>
                <ul className="divide-y rounded-2xl bg-card ring-1 ring-border">
                  {list.map((a) => {
                    const Icon = KIND_ICON[a.kind];
                    return (
                      <li key={a.id}>
                        <button type="button" onClick={() => openArticle(a.slug)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted">
                          <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                          <span>
                            <span className="block font-semibold">{a.title}</span>
                            {a.summary && <span className="block text-sm text-muted-foreground">{a.summary}</span>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="space-y-5">
            <Assistant articles={articles} onOpen={openArticle} onTicket={toTicket} />
            <TicketForm key={ticketSubject} initialSubject={ticketSubject} onSent={() => setSentCount((n) => n + 1)} />
          </div>
        </div>
      )}

      <section className="space-y-2" aria-labelledby="mes-demandes">
        <h2 id="mes-demandes" className="flex items-center gap-2 text-lg font-bold">
          <LifeBuoy className="size-5" /> Mes demandes d&apos;assistance
        </h2>
        <OutboxList key={sentCount} kind="ticket" limit={5} emptyText="Aucune demande en attente d'envoi sur cet appareil." />
        {tickets.length > 0 ? (
          <div className="space-y-2">
            {tickets.map((t) => (
              <TicketThread key={t.id} t={t} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Aucune demande transmise pour le moment.</p>
        )}
      </section>
    </div>
  );
}
