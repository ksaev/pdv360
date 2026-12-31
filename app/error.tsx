"use client";
import { useEffect } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="grid min-h-dvh flex-1 place-items-center p-6">
      <div className="panel w-full max-w-md p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-xl bg-warning-soft text-warning">
          <TriangleAlert className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-bold">Cette page n&apos;a pas pu s&apos;afficher</h1>
        <p className="mt-2 text-sm text-pretty text-muted-foreground">
          Le serveur ou sa base de données ne répond pas. Les saisies en attente dans PDV Express sont conservées sur cet appareil.
        </p>
        <button type="button" onClick={() => retry()} className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-white hover:bg-primary/90">
          <RefreshCw className="size-4" /> Réessayer
        </button>
        {/* Rechargement complet volontaire : l'état du client peut être incohérent après une erreur. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="mt-2 inline-flex h-11 w-full items-center justify-center text-sm font-semibold text-primary">
          Retour à l&apos;accueil
        </a>
      </div>
    </main>
  );
}
