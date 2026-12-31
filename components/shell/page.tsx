import Link from "next/link";
import { ArrowLeft, Inbox, type LucideIcon } from "lucide-react";
import { PageHelp } from "@/components/help/page-help";
import { cn } from "@/lib/utils";

/** En-tête unique de toutes les pages : titre à gauche, filtres et actions à droite. */
export function PageHeader({
  title,
  description,
  eyebrow,
  help,
  back,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: React.ReactNode;
  help?: string;
  back?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-1 inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <ArrowLeft className="size-4" /> {back.label}
          </Link>
        )}
        {eyebrow && <p className="text-sm font-medium text-primary">{eyebrow}</p>}
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-[1.75rem]">{title}</h1>
          {help && <PageHelp slug={help} />}
        </div>
        {description && <p className="mt-1 max-w-[95ch] text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap items-start gap-2 xl:justify-end">{children}</div>}
    </header>
  );
}

/** Cadre standard. `flush` : le contenu (liste, tableau) va jusqu'aux bords. */
export function Panel({
  title,
  description,
  icon: Icon,
  action,
  flush = false,
  className,
  bodyClassName,
  children,
  id,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={cn("panel flex min-w-0 scroll-mt-20 flex-col overflow-hidden", className)}>
      {(title || action) && (
        <div className={cn("flex items-start justify-between gap-3 px-4 pt-4 sm:px-5", flush ? "border-b border-border pb-3.5" : "pb-3")}>
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              {Icon && <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />}
              {title}
            </h2>
            {description && <p className="mt-0.5 text-[13px] text-pretty text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={cn("flex-1", !flush && "px-4 pb-4 sm:px-5 sm:pb-5", !flush && !title && !action && "pt-4 sm:pt-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export type Metric = {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "default" | "positive" | "negative" | "warning" | "brand";
};

/** Bande de chiffres clés : un seul cadre, cellules toujours remplies (2 colonnes sur mobile). */
export function MetricStrip({ items, className }: { items: Metric[]; className?: string }) {
  const odd = items.length % 2 === 1;
  return (
    <dl
      className={cn("panel grid grid-cols-2 gap-px overflow-hidden bg-border lg:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]", className)}
      style={{ "--cols": items.length } as React.CSSProperties}
    >
      {items.map((m, i) => (
        <div
          key={m.label}
          className={cn("min-w-0 bg-card px-4 py-3.5 sm:px-5 sm:py-4", m.tone === "brand" && "bg-primary text-primary-foreground dark:bg-[#1d4ed8]", odd && i === 0 && "col-span-2 lg:col-span-1")}
        >
          <dt className={cn("text-[13px] font-medium", m.tone === "brand" ? "text-white/85" : "text-muted-foreground")}>{m.label}</dt>
          <dd
            className={cn(
              "amount mt-1 text-lg font-bold sm:text-2xl",
              m.tone === "positive" && "text-success",
              m.tone === "negative" && "text-danger",
              m.tone === "warning" && "text-warning",
            )}
          >
            {m.value}
          </dd>
          {m.hint && <dd className={cn("mt-0.5 text-xs", m.tone === "brand" ? "text-white/80" : "text-muted-foreground")}>{m.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, children, className }: { icon?: LucideIcon; title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid place-items-center px-6 py-10 text-center", className)}>
      <span className="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="mt-3 text-sm font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-pretty text-muted-foreground">{children}</div>}
    </div>
  );
}
