"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CornerDownLeft, Search, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type Command = { href: string; label: string; group: string; icon: LucideIcon; keywords?: string };

const EVENT = "pdv360:search";
export const openCommandPalette = () => window.dispatchEvent(new Event(EVENT));
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Accès rapide (Ctrl/⌘ + K) : pages, actions et recherche dans l'historique. */
export function CommandPalette({ commands }: { commands: Command[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const show = () => {
      setQ("");
      setIndex(0);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(EVENT, show);
    };
  }, []);

  const words = norm(q).split(" ").filter(Boolean);
  const results = commands.filter((c) => {
    const text = norm(`${c.label} ${c.group} ${c.keywords ?? ""}`);
    return words.every((w) => text.includes(w));
  });
  if (q.trim().length >= 2)
    results.push({
      href: `/historique?period=all&q=${encodeURIComponent(q.trim())}`,
      label: `Chercher « ${q.trim()} » dans les opérations`,
      group: "Historique",
      icon: Search,
    });
  const active = Math.min(index, Math.max(0, results.length - 1));

  function move(to: number) {
    const next = (to + results.length) % Math.max(1, results.length);
    setIndex(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }
  function go(c: Command | undefined) {
    if (!c) return;
    setOpen(false);
    router.push(c.href);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false} className="top-[12dvh] max-h-[76dvh] translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-2xl p-0 shadow-2xl sm:max-w-xl">
        <DialogTitle className="sr-only">Recherche rapide</DialogTitle>
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
              e.preventDefault();
              if (e.key === "Enter") go(results[active]);
              else move(active + (e.key === "ArrowDown" ? 1 : -1));
            }}
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={results.length ? `palette-${active}` : undefined}
            placeholder="Page, action, référence, client…"
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul ref={list} id="palette-list" role="listbox" aria-label="Résultats" className="min-h-0 overflow-y-auto p-2">
          {results.map((c, i) => (
            <li
              key={c.href + c.label}
              id={`palette-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setIndex(i)}
              onClick={() => go(c)}
              className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px]", i === active && "bg-accent text-accent-foreground")}
            >
              <c.icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">{c.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{c.group}</span>
            </li>
          ))}
          {results.length === 0 && <li className="px-3 py-8 text-center text-muted-foreground">Aucun résultat. Tapez au moins 2 lettres pour chercher une opération.</li>}
        </ul>
        <div className="hidden items-center gap-4 border-t px-4 py-2.5 text-xs text-muted-foreground sm:flex">
          <span>↑ ↓ pour choisir</span>
          <span className="inline-flex items-center gap-1"><CornerDownLeft className="size-3.5" /> pour ouvrir</span>
          <span>Échap pour fermer</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
