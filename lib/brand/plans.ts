// Offres commerciales affichées sur /decouvrir.
// Tarifs indicatifs : à ajuster par KSTA GROUP (montants en F CFA, hors taxes).
export type Plan = {
  id: string;
  name: string;
  price: number | null; // null = sur devis
  unit?: string;
  pitch: string;
  features: string[];
  highlight?: boolean;
  cta: string;
};

export const PLANS: Plan[] = [
  {
    id: "essentiel",
    name: "Essentiel",
    price: 0,
    unit: "pour toujours",
    pitch: "Pour démarrer seul au guichet.",
    features: ["1 point de vente", "1 utilisateur", "PDV Express hors connexion", "Reçus avec QR de vérification", "Clôture de caisse avec billetage"],
    cta: "Commencer gratuitement",
  },
  {
    id: "pro",
    name: "Pro",
    price: 9900,
    unit: "par point de vente / mois",
    pitch: "Pour le gérant qui veut piloter et déléguer.",
    features: [
      "Utilisateurs illimités (gérant, agents, lecteur)",
      "Alertes d'autonomie des puces",
      "Rapports et exports Excel / PDF",
      "Suivi des commissions opérateurs",
      "Impression thermique 58 / 80 mm",
      "Journal d'audit complet",
    ],
    highlight: true,
    cta: "Essayer le Pro",
  },
  {
    id: "reseau",
    name: "Réseau",
    price: null,
    pitch: "Pour les réseaux de kiosques et les distributeurs.",
    features: ["Points de vente illimités", "Vue consolidée multi-PDV", "Accompagnement au déploiement", "Formation des agents", "Support prioritaire"],
    cta: "Parler à KSTA GROUP",
  },
];
