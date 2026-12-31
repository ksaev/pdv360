import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  BadgeCheck,
  Calculator,
  Check,
  Gauge,
  Printer,
  QrCode,
  ShieldCheck,
  Store,
  WifiOff,
  Zap,
  Users,
  ChevronDown,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";
import { PLANS } from "@/lib/brand/plans";
import { formatAmount } from "@/lib/domain/money";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: { absolute: "PDV 360 — le logiciel des points de vente Mobile Money" },
  description:
    "Dépôts, retraits, puces, caisse et commissions sur un seul écran. Fonctionne hors connexion, reçus vérifiables par QR code, clôture de caisse avec billetage. By KSTA GROUP.",
};

const FEATURES = [
  { icon: Zap, title: "PDV Express", text: "Un dépôt ou un retrait saisi en moins de 10 secondes, avec calcul automatique des frais et des commissions." },
  { icon: WifiOff, title: "Hors connexion", text: "Coupure réseau ? Continuez à servir. Les opérations sont chiffrées sur l'appareil puis synchronisées sans doublon." },
  { icon: Gauge, title: "Autonomie des puces", text: "PDV 360 estime combien de temps chaque puce et chaque caisse tiendront, et vous alerte avant la rupture." },
  { icon: Calculator, title: "Clôture avec billetage", text: "Comptez billets et pièces, l'écart se calcule tout seul. Comptage à l'aveugle pour les agents, rapport envoyé sur WhatsApp." },
  { icon: QrCode, title: "Reçus vérifiables", text: "Chaque reçu porte un QR code : votre client vérifie en ligne qu'il est authentique et n'a pas été modifié." },
  { icon: Store, title: "Multi-points de vente", text: "Chaque kiosque a ses caisses et ses puces. Le gérant voit tout, l'agent ne voit que son guichet." },
  { icon: ShieldCheck, title: "Traçabilité totale", text: "Rien ne s'efface : annulations motivées, corrections historisées, journal d'audit avec l'auteur de chaque action." },
  { icon: Printer, title: "Impression thermique", text: "Tickets 58 ou 80 mm sur imprimante ESC/POS en Bluetooth ou USB (selon modèles), ou en PDF à partager." },
];

const STEPS = [
  { n: "1", title: "Créez votre compte", text: "Votre entreprise et votre premier point de vente sont prêts en une minute." },
  { n: "2", title: "Saisissez vos soldes", text: "Caisse espèces et puces de chaque opérateur : PDV 360 calcule tout le reste." },
  { n: "3", title: "Servez vos clients", text: "Dépôts, retraits, reçus. Le soir, clôturez la caisse et envoyez le rapport." },
];

const FAQ = [
  {
    q: "PDV 360 effectue-t-il les transferts à ma place ?",
    a: "Non. Vous réalisez l'opération sur votre téléphone opérateur comme d'habitude ; PDV 360 l'enregistre, tient vos soldes et vos commissions. Une opération n'est marquée « confirmée » que si vous l'avez vérifiée sur votre relevé.",
  },
  {
    q: "Que se passe-t-il sans internet ?",
    a: "PDV Express continue de fonctionner. Les opérations sont stockées chiffrées sur l'appareil et envoyées au serveur dès le retour du réseau, sans doublon. Rien n'est supprimé avant la confirmation du serveur.",
  },
  {
    q: "Faut-il installer une application ?",
    a: "PDV 360 s'installe directement depuis le navigateur (Android, iPhone, ordinateur), sans magasin d'applications. Une icône apparaît sur l'écran d'accueil.",
  },
  {
    q: "Mes agents peuvent-ils voir mes chiffres ?",
    a: "Chaque membre a un rôle : propriétaire, gérant, agent ou lecteur. Un agent ne voit que son point de vente et ne peut ni annuler ni modifier les soldes.",
  },
  {
    q: "Quels opérateurs sont pris en charge ?",
    a: "Tous ceux que vous utilisez : vous ajoutez vos opérateurs et leurs grilles de frais. PDV 360 est édité par KSTA GROUP et n'est affilié à aucun opérateur.",
  },
];

export default function DiscoverPage() {
  const whatsapp = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP;
  const contact = whatsapp ? `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent("Bonjour KSTA GROUP, je souhaite une démonstration de PDV 360.")}` : "/login?mode=signup";
  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* En-tête */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-navy/95 text-white backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Link href="/decouvrir" aria-label="PDV 360 by KSTA GROUP">
            <BrandLogo tone="dark" withPublisher className="h-10" />
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-blue-100 md:flex" aria-label="Sections">
            <a href="#fonctionnalites" className="hover:text-white">Fonctionnalités</a>
            <a href="#tarifs" className="hover:text-white">Tarifs</a>
            <a href="#faq" className="hover:text-white">Questions</a>
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block"><ThemeToggle /></div>
            <Link href="/login" className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-white hover:bg-white/10 sm:inline-flex">Se connecter</Link>
            <Link href="/login?mode=signup" className="inline-flex items-center gap-1 rounded-xl bg-gold px-3 py-2 text-sm font-bold whitespace-nowrap text-navy hover:bg-gold/90">
              Essai gratuit
            </Link>
          </div>
        </div>
      </header>

      {/* Héros */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div className="pointer-events-none absolute inset-0 opacity-60" aria-hidden style={{ background: "radial-gradient(60rem 30rem at 85% -10%, rgba(37,99,235,.55), transparent 60%), radial-gradient(40rem 24rem at -10% 110%, rgba(201,163,74,.25), transparent 60%)" }} />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-[1.1fr_1fr] md:py-20">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-blue-100 ring-1 ring-white/15">
              <BadgeCheck className="size-3.5 text-gold" /> Conçu pour les kiosques Mobile Money d&apos;Afrique de l&apos;Ouest
            </span>
            <h1 className="font-heading text-4xl leading-[1.08] font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              Votre point de vente, <span className="text-gold">sous contrôle</span>. Même sans réseau.
            </h1>
            <p className="max-w-xl text-base text-blue-100 sm:text-lg">
              Dépôts, retraits, puces, caisse et commissions sur un seul écran. PDV 360 vous dit ce que vous avez gagné, ce qu&apos;il reste en caisse et
              quand recharger vos puces.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row lg:max-xl:flex-col lg:max-xl:max-w-xs">
              <Link href="/login?mode=signup" className="inline-flex h-12 items-center whitespace-nowrap justify-center gap-2 rounded-xl bg-gold px-5 font-bold text-navy shadow-lg shadow-black/20 hover:bg-gold/90">
                Créer mon compte gratuit <ArrowRight className="size-4" />
              </Link>
              <a href={contact} className="inline-flex h-12 items-center whitespace-nowrap justify-center rounded-xl px-5 font-semibold text-white ring-1 ring-white/25 hover:bg-white/10">
                Demander une démonstration
              </a>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-blue-100">
              {["Sans carte bancaire", "Installation en 1 minute", "Données chiffrées"].map((t) => (
                <li key={t} className="flex items-center gap-1.5"><Check className="size-4 text-gold" />{t}</li>
              ))}
            </ul>
          </div>
          <PhoneMock />
        </div>
      </section>

      {/* Bandeau de valeur */}
      <section className="border-b border-border bg-card">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 text-center md:grid-cols-4">
          {[
            ["< 10 s", "pour saisir une opération"],
            ["0", "opération perdue hors connexion"],
            ["100 %", "des reçus vérifiables par QR"],
            ["4 rôles", "pour déléguer sans risque"],
          ].map(([k, v]) => (
            <div key={v}>
              <dt className="font-heading text-3xl font-extrabold text-primary">{k}</dt>
              <dd className="mt-1 text-sm text-muted-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Fonctionnalités */}
      <section id="fonctionnalites" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 md:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold tracking-wide text-primary uppercase">Fonctionnalités</p>
          <h2 className="mt-2 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">Tout ce qu&apos;un guichet Mobile Money exige. Rien de superflu.</h2>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <article key={f.title} className="group rounded-2xl bg-card p-5 ring-1 ring-border transition-all hover:-translate-y-0.5 hover:shadow-lg hover:ring-primary/30">
              <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-white">
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-heading text-lg font-bold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Comment ça marche */}
      <section className="bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-center font-heading text-3xl font-extrabold tracking-tight">Opérationnel aujourd&apos;hui</h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="relative rounded-2xl bg-card p-6 ring-1 ring-border">
                <span className="grid size-10 place-items-center rounded-full bg-navy font-heading text-lg font-extrabold text-gold">{s.n}</span>
                <h3 className="mt-4 font-heading text-lg font-bold">{s.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Users className="size-4" /> Invitez ensuite vos agents par lien sécurisé, chacun sur son propre téléphone.
          </div>
        </div>
      </section>

      {/* Tarifs */}
      <section id="tarifs" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 md:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold tracking-wide text-primary uppercase">Tarifs</p>
          <h2 className="mt-2 font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">Simple, sans engagement</h2>
          <p className="mt-2 text-muted-foreground">Commencez gratuitement. Passez au Pro quand votre activité grandit.</p>
        </div>
        <div className="mt-10 grid items-start gap-4 lg:grid-cols-3">
          {PLANS.map((p) => (
            <article
              key={p.id}
              className={
                p.highlight
                  ? "relative rounded-3xl bg-navy p-7 text-white shadow-2xl ring-2 ring-gold lg:-mt-4"
                  : "rounded-3xl bg-card p-7 ring-1 ring-border"
              }
            >
              {p.highlight && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gold px-3 py-1 text-xs font-bold text-navy">Le plus choisi</span>
              )}
              <h3 className="font-heading text-xl font-bold">{p.name}</h3>
              <p className={p.highlight ? "mt-1 text-sm text-blue-100" : "mt-1 text-sm text-muted-foreground"}>{p.pitch}</p>
              <div className="mt-5 flex items-baseline gap-2">
                <span className="amount font-heading text-4xl font-extrabold tracking-tight">
                  {p.price === null ? "Sur devis" : p.price === 0 ? "0 F" : formatAmount(p.price)}
                </span>
              </div>
              {p.unit && <div className={p.highlight ? "text-xs text-blue-200" : "text-xs text-muted-foreground"}>{p.unit}</div>}
              <ul className="mt-6 space-y-2.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className={p.highlight ? "mt-0.5 size-4 shrink-0 text-gold" : "mt-0.5 size-4 shrink-0 text-primary"} />
                    {f}
                  </li>
                ))}
              </ul>
              <a
                href={p.price === null ? contact : "/login?mode=signup"}
                className={
                  p.highlight
                    ? "mt-7 flex h-12 items-center justify-center rounded-xl bg-gold font-bold text-navy hover:bg-gold/90"
                    : "mt-7 flex h-12 items-center justify-center rounded-xl font-semibold ring-1 ring-border hover:bg-muted"
                }
              >
                {p.cta}
              </a>
            </article>
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">Prix en F CFA hors taxes. Paiement mensuel, résiliable à tout moment.</p>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-16">
          <h2 className="text-center font-heading text-3xl font-extrabold tracking-tight">Questions fréquentes</h2>
          <div className="mt-8 space-y-3">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-2xl bg-card p-5 ring-1 ring-border open:ring-primary/30">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {f.q}
                  <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Appel final */}
      <section className="bg-navy text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-5 px-4 py-16 text-center">
          <h2 className="max-w-2xl font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">Fermez votre caisse ce soir en sachant exactement où vous en êtes.</h2>
          <Link href="/login?mode=signup" className="inline-flex h-12 items-center gap-2 rounded-xl bg-gold px-6 font-bold text-navy hover:bg-gold/90">
            Créer mon compte gratuit <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground sm:flex-row">
          <span>© {new Date().getFullYear()} KSTA GROUP · PDV 360</span>
          <nav className="flex gap-4" aria-label="Liens utiles">
            <Link href="/installer" className="hover:text-foreground">Installer l&apos;application</Link>
            <Link href="/marque" className="hover:text-foreground">Charte</Link>
            <Link href="/login" className="hover:text-foreground">Connexion</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** Aperçu illustratif de l'écran PDV Express (chiffres fictifs, purement décoratifs). */
function PhoneMock() {
  return (
    <div className="relative mx-auto w-full max-w-[300px]" aria-hidden>
      <div className="absolute -inset-6 rounded-[3rem] bg-primary/30 blur-3xl" />
      <div className="relative rounded-[2.4rem] bg-[#0a1430] p-2.5 shadow-2xl ring-1 ring-white/15">
        <div className="overflow-hidden rounded-[1.9rem] bg-background text-foreground">
          <div className="flex items-center justify-between bg-navy px-4 pt-3 pb-4 text-white">
            <span className="text-xs font-semibold">PDV Express</span>
            <span className="rounded-full bg-success/20 px-2 py-0.5 text-[10px] font-semibold text-green-200">En ligne</span>
          </div>
          <div className="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-2 text-center text-xs font-bold">
              <span className="rounded-xl bg-primary py-2.5 text-white">Dépôt</span>
              <span className="rounded-xl bg-muted py-2.5">Retrait</span>
            </div>
            <div className="rounded-xl bg-card p-3 ring-1 ring-border">
              <div className="text-[10px] text-muted-foreground">Montant</div>
              <div className="amount font-heading text-2xl font-extrabold">25 000 F</div>
              <div className="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>Commission</span><span className="font-semibold text-success">+ 125 F</span></div>
            </div>
            <div className="space-y-1.5">
              {[
                ["Puce A", "82%", "bg-primary"],
                ["Puce B", "46%", "bg-primary"],
                ["Caisse", "18%", "bg-danger"],
              ].map(([n, w, c]) => (
                <div key={n}>
                  <div className="flex justify-between text-[10px]"><span className="font-semibold">{n}</span><span className="text-muted-foreground">{w}</span></div>
                  <div className="h-1.5 rounded-full bg-muted"><div className={`h-full rounded-full ${c}`} style={{ width: w }} /></div>
                </div>
              ))}
            </div>
            <div className="rounded-xl bg-navy py-3 text-center text-sm font-bold text-gold">Valider · imprimer le reçu</div>
          </div>
        </div>
      </div>
    </div>
  );
}
