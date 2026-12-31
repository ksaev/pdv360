"use client";
// Visite guidée interactive. Fonctionne hors connexion (contenu embarqué).
// Les démonstrations utilisent des données FICTIVES isolées : rien n'est envoyé ni enregistré.
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ArrowLeft, ArrowRight, X, PlayCircle, RotateCcw } from "lucide-react";
import { markTourDone } from "@/app/actions/context";
import { BrandSymbol } from "@/components/brand/logo";
import { formatAmount } from "@/lib/domain/money";
import { can, type Role } from "@/lib/tenancy/permissions";
import { cn } from "@/lib/utils";

type Step = { id: string; target?: string; title: string; body: React.ReactNode; demo?: "deposit" | "withdrawal" };

function Demo({ kind }: { kind: "deposit" | "withdrawal" }) {
  // Exemple fictif : Orange Money, 50 000 F, frais 0 (dépôt) / 500 (retrait), commission 250.
  const A = 50000;
  const F = kind === "deposit" ? 0 : 500;
  const C = 250;
  const rows =
    kind === "deposit"
      ? [
          ["Le client vous remet", formatAmount(A + F), "Caisse espèces +"],
          ["Vous envoyez depuis votre puce", formatAmount(A), "Puce Orange Money −"],
          ["Votre gain (frais + commission)", formatAmount(F + C), "Revenu"],
        ]
      : [
          ["Le client vous envoie", formatAmount(A), "Puce Orange Money +"],
          ["Vous lui remettez en espèces", formatAmount(A - F), "Caisse espèces −"],
          ["Votre gain (frais + commission)", formatAmount(F + C), "Revenu"],
        ];
  return (
    <div className="mt-3 rounded-xl border border-dashed border-gold/70 bg-gold/5 p-3">
      <div className="mb-2 text-[11px] font-bold tracking-wide text-gold uppercase">Démonstration · données fictives · rien n&apos;est enregistré</div>
      <div className="mb-2 text-sm font-semibold">
        {kind === "deposit" ? "Dépôt" : "Retrait"} Orange Money de {formatAmount(A)}
      </div>
      <dl className="space-y-1.5 text-sm">
        {rows.map(([l, v, t]) => (
          <div key={l} className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground">
              {l} <span className="text-[11px] opacity-80">({t})</span>
            </dt>
            <dd className="amount font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">Le montant transféré n&apos;est jamais compté comme un gain : seuls les frais et la commission le sont.</p>
    </div>
  );
}

const STEPS: Step[] = [
  {
    id: "welcome",
    title: "Bienvenue sur PDV 360",
    body: (
      <>
        PDV 360 enregistre vos dépôts, retraits, caisses et commissions, et produit des reçus vérifiables. Cette visite dure environ deux minutes.
        Vous pouvez l&apos;ignorer et la reprendre plus tard depuis le Centre d&apos;aide.
      </>
    ),
  },
  {
    id: "dashboard",
    target: "nav-dashboard",
    title: "L'accueil",
    body: <>Vos soldes du jour, les volumes de dépôts et retraits, vos revenus (frais + commissions) et les opérations récentes, pour le point de vente actif.</>,
  },
  {
    id: "pos",
    target: "pos-switcher",
    title: "Organisation et point de vente",
    body: <>Chaque point de vente a ses propres caisses et puces. Toutes les opérations sont enregistrées sur le point de vente affiché ici.</>,
  },
  {
    id: "caisses",
    target: "nav-caisses",
    title: "Caisses et puces",
    body: (
      <>
        Les espèces (caisse physique) et l&apos;argent électronique (puces Orange Money, MTN MoMo, Moov Money, Wave) sont <b>toujours séparés</b>.
        Les soldes sont recalculés à partir des opérations : ils ne sont jamais saisis à la main.
      </>
    ),
  },
  {
    id: "partners",
    target: "nav-associes",
    title: "Vos associés",
    body: <>Suivez l&apos;argent envoyé, reçu ou rechargé pour l&apos;autre. Chaque mouvement est confirmé des deux côtés, et vous voyez le même solde.</>,
  },
  { id: "deposit", title: "Exemple : un dépôt", demo: "deposit", body: <>Le client vous donne des espèces, vous lui envoyez de l&apos;argent électronique.</> },
  { id: "withdrawal", title: "Exemple : un retrait", demo: "withdrawal", body: <>Le client vous envoie de l&apos;argent électronique, vous lui remettez des espèces.</> },
  {
    id: "commissions",
    target: "nav-caisses",
    title: "Les commissions",
    body: (
      <>
        Les frais et commissions sont calculés automatiquement selon votre grille (par opérateur et par tranche de montant). Les commissions versées plus tard
        par l&apos;opérateur apparaissent « à percevoir » jusqu&apos;à leur encaissement.
      </>
    ),
  },
  {
    id: "receipts",
    target: "nav-express",
    title: "Les reçus",
    body: (
      <>
        Chaque opération produit un reçu (58 mm, 80 mm, A5, A4, PDF ou image) avec un <b>QR code de vérification</b>. Le QR code prouve que le reçu correspond à
        un enregistrement PDV 360 ; il ne prouve pas que l&apos;opérateur a exécuté le transfert.
      </>
    ),
  },
  {
    id: "sync",
    target: "sync",
    title: "Hors connexion et synchronisation",
    body: (
      <>
        Sans Internet, le PDV Express continue de fonctionner : vos opérations sont conservées sur l&apos;appareil (reçu « provisoire ») puis envoyées
        automatiquement au retour du réseau. Ce voyant indique la connexion, le nombre d&apos;opérations en attente et la dernière synchronisation.
      </>
    ),
  },
  {
    id: "end",
    target: "nav-express",
    title: "À vous de jouer",
    body: <>Commencez par le PDV Express : type d&apos;opération, opérateur, montant, valider. Le reçu est prêt immédiatement.</>,
  },
];

const LS = "pdv360:tour";

function visibleTarget(name?: string): HTMLElement | null {
  if (!name) return null;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`))) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  // Variante mobile
  if (name === "nav-express") return visibleTarget("nav-express-mobile");
  return null;
}

/** Relancer la visite depuis n'importe où : window.dispatchEvent(new Event("pdv360:tour")) */
export function startTour() {
  localStorage.setItem(LS, JSON.stringify({ step: 0, state: "running" }));
  window.dispatchEvent(new Event("pdv360:tour"));
}

export function GuidedTour({ autoStart, role }: { autoStart: boolean; role: Role }) {
  const pathname = usePathname();
  const steps = STEPS.filter((s) => role !== "viewer" || (s.id !== "deposit" && s.id !== "withdrawal")).filter((s) => s.id !== "partners" || can(role, "partner.manage"));
  const [state, setState] = useState<"idle" | "running" | "paused">("idle");
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const saved = (() => {
      try {
        return JSON.parse(localStorage.getItem(LS) ?? "null") as { step: number; state: "running" | "paused" | "done" } | null;
      } catch {
        return null;
      }
    })();
    // Reprise de la visite enregistrée sur l'appareil (localStorage = système externe, lu après hydratation).
    if (saved?.state === "paused") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setI(saved.step);
      setState("paused");
    } else if (saved?.state === "running" || (autoStart && saved?.state !== "done")) {
      setI(saved?.step ?? 0);
      setState("running");
    }
    const onStart = () => {
      setI(0);
      setState("running");
    };
    window.addEventListener("pdv360:tour", onStart);
    return () => window.removeEventListener("pdv360:tour", onStart);
  }, [autoStart]);

  const step = steps[Math.min(i, steps.length - 1)];

  const place = useCallback(() => {
    document.querySelectorAll(".tour-highlight").forEach((e) => e.classList.remove("tour-highlight"));
    if (state !== "running") return setRect(null);
    const el = visibleTarget(step?.target);
    if (el) {
      el.scrollIntoView({ block: "nearest" });
      el.classList.add("tour-highlight");
      setRect(el.getBoundingClientRect());
    } else setRect(null);
  }, [state, step]);

  useLayoutEffect(() => {
    // Mesure du DOM puis positionnement de la bulle : cas d'usage prévu de useLayoutEffect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    place();
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      document.querySelectorAll(".tour-highlight").forEach((e) => e.classList.remove("tour-highlight"));
    };
  }, [place]);

  useEffect(() => {
    if (state === "idle") return;
    localStorage.setItem(LS, JSON.stringify({ step: i, state }));
  }, [i, state]);

  function finish() {
    localStorage.setItem(LS, JSON.stringify({ step: 0, state: "done" }));
    setState("idle");
    void markTourDone().catch(() => {});
  }

  if (state === "paused")
    return pathname !== "/aide" ? null : (
      <button
        type="button"
        onClick={() => setState("running")}
        className="no-print fixed right-4 bottom-24 z-40 inline-flex items-center gap-2 rounded-full bg-navy px-3.5 py-2 text-sm font-semibold text-white shadow-lg md:bottom-6"
      >
        <PlayCircle className="size-4" /> <span className="max-md:sr-only">Reprendre la visite</span> {i + 1}/{steps.length}
      </button>
    );
  if (state !== "running" || !step) return null;

  // Carte positionnée près de l'élément mis en évidence (ou centrée).
  const W = 360;
  let style: React.CSSProperties = { left: "50%", top: "50%", transform: "translate(-50%,-50%)" };
  if (rect && typeof window !== "undefined") {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 640) style = { left: 12, right: 12, bottom: 88 };
    else if (rect.right + W + 24 < vw) style = { left: rect.right + 16, top: Math.min(Math.max(12, rect.top - 8), vh - 340) };
    else style = { left: Math.max(12, Math.min(rect.left, vw - W - 12)), top: Math.min(rect.bottom + 12, vh - 340) };
  }
  const last = i >= steps.length - 1;

  return (
    <div className="no-print fixed inset-0 z-60" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {!rect && <div className="absolute inset-0 bg-[rgb(5_11_26/0.55)]" />}
      <div className={cn("absolute w-auto rounded-2xl bg-card p-5 text-card-foreground shadow-2xl ring-1 ring-border sm:w-[360px]")} style={style}>
        <div className="mb-3 flex items-center gap-2">
          <BrandSymbol className="size-6" />
          <span className="text-xs font-semibold text-muted-foreground">
            Visite guidée · étape {i + 1} sur {steps.length}
          </span>
          <button type="button" onClick={finish} className="ml-auto grid size-8 place-items-center rounded-lg hover:bg-muted" aria-label="Ignorer la visite">
            <X className="size-4" />
          </button>
        </div>
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
        </div>
        <h2 id="tour-title" className="text-lg font-bold">
          {step.title}
        </h2>
        <div className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{step.body}</div>
        {step.demo && <Demo kind={step.demo} />}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {i > 0 && (
            <button type="button" onClick={() => setI(i - 1)} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold ring-1 ring-border hover:bg-muted">
              <ArrowLeft className="size-4" /> Précédent
            </button>
          )}
          {i > 0 && (
            <button type="button" onClick={() => setI(0)} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm text-muted-foreground hover:bg-muted" title="Recommencer">
              <RotateCcw className="size-4" />
              <span className="sr-only">Recommencer</span>
            </button>
          )}
          <button type="button" onClick={() => setState("paused")} className="h-11 rounded-xl px-3 text-sm text-muted-foreground hover:bg-muted">
            Plus tard
          </button>
          <button
            type="button"
            onClick={() => (last ? finish() : setI(i + 1))}
            className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90"
          >
            {last ? "Terminer" : "Suivant"} {!last && <ArrowRight className="size-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
