import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PDV 360 — by KSTA GROUP",
    short_name: "PDV 360",
    description: "Toutes vos opérations. Un seul contrôle. Dépôts, retraits, caisses, commissions et reçus vérifiables.",
    start_url: "/express",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    dir: "ltr",
    prefer_related_applications: false,
    orientation: "portrait",
    background_color: "#0B1F44",
    theme_color: "#0B1F44",
    lang: "fr",
    categories: ["finance", "business", "productivity"],
    icons: [
      { src: "/brand/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/brand/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "PDV Express", short_name: "Express", description: "Dépôt ou retrait rapide", url: "/express", icons: [{ src: "/brand/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Historique", url: "/historique", icons: [{ src: "/brand/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Caisses & puces", short_name: "Caisses", url: "/caisses", icons: [{ src: "/brand/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Synchronisation", url: "/synchronisation", icons: [{ src: "/brand/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
  };
}
