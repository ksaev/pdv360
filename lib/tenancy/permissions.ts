// Matrice des permissions — appliquée CÔTÉ SERVEUR dans chaque action et route.
// L'interface ne fait que masquer ce qui serait refusé de toute façon.

export type Role = "owner" | "manager" | "agent" | "viewer";

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Propriétaire",
  manager: "Gérant",
  agent: "Agent",
  viewer: "Lecture seule",
};

export const PERMISSIONS = {
  "op.create": ["owner", "manager", "agent"],
  "op.void": ["owner", "manager"],
  "op.confirm": ["owner", "manager"],
  "op.reference": ["owner", "manager", "agent"],
  "op.sign": ["owner", "manager", "agent"],
  "receipt.issue": ["owner", "manager", "agent"],
  "funds.manage": ["owner", "manager"], // soldes d'ouverture, transferts, ajustements
  "personal.manage": ["owner", "manager"], // dépenses, avances, remboursements
  "partner.manage": ["owner", "manager"], // comptes associés : déclarer, confirmer, refuser
  "report.view": ["owner", "manager", "viewer"],
  "report.export": ["owner", "manager"],
  "pos.all": ["owner", "manager", "viewer"], // voir tous les PDV de l'organisation
  "settings.manage": ["owner", "manager"], // opérateurs, grilles, modèles de reçus
  "pos.manage": ["owner"],
  "members.manage": ["owner", "manager"],
  "org.manage": ["owner"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, p: Permission): boolean {
  return !!role && (PERMISSIONS[p] as readonly Role[]).includes(role);
}

/** Un gérant ne peut inviter / gérer que des agents et des lecteurs. */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (actor === "owner") return target !== "owner";
  if (actor === "manager") return target === "agent" || target === "viewer";
  return false;
}
