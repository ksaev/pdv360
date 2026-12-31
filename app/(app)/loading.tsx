/** Squelette affiché pendant le chargement d'une page : même gabarit, sans saut visuel. */
export default function Loading() {
  return (
    <div className="space-y-5" role="status">
      <span className="sr-only">Chargement…</span>
      <div className="space-y-2">
        <div className="skeleton h-8 w-56" />
        <div className="skeleton h-4 w-full max-w-sm" />
      </div>
      <div className="skeleton h-24" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="skeleton h-80" />
        <div className="skeleton h-80" />
      </div>
    </div>
  );
}
