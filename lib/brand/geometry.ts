// PDV 360 — construction géométrique du logo (source unique de vérité).
// Toutes les déclinaisons (SVG, PNG, PDF, composants React, reçus) dérivent de ce fichier.
//
// SYMBOLE (grille 64 × 64)
//   • Anneau 360° : centre (32,32), rayon extérieur 27, rayon intérieur 17 (épaisseur 10).
//   • « Point de contrôle » : carré or de demi-côté 5,5 posé sur l'axe médian de l'anneau
//     (rayon 22) à −45° (en haut à droite) : il apparaît en losange ◆, affleurant l'anneau.
//   • L'anneau est interrompu par deux coupes droites parallèles aux côtés du losange, avec un
//     jeu constant de 2,5 : coupes franches en biais à l'écran, écho discret aux coupes
//     biseautées du monogramme KSTA.
//
// LETTRAGE « PDV 360 » (dessiné sur mesure, hauteur de capitale 40, fût 8)
//   Formes géométriques : fûts droits, demi-cercles, stades — même famille que l'anneau.

export const BRAND = {
  navy: "#0B1F44",
  blue: "#2563EB",
  white: "#FFFFFF",
  grey: "#F3F4F6",
  gold: "#C9A34A",
  // Variantes calculées pour fond sombre
  blueOnDark: "#60A5FA",
  name: "PDV 360",
  publisher: "KSTA GROUP",
  tagline: "Toutes vos opérations. Un seul contrôle.",
} as const;

const r3 = (n: number) => Math.round(n * 1000) / 1000;
type P = [number, number];
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
const mul = (a: P, k: number): P => [a[0] * k, a[1] * k];
const fmt = (p: P) => `${r3(p[0])} ${r3(p[1])}`;

/** Intersection du segment [a,b] avec le cercle de centre c et rayon R. */
function segCircle(a: P, b: P, c: P, R: number): P {
  const d: P = [b[0] - a[0], b[1] - a[1]];
  const f: P = [a[0] - c[0], a[1] - c[1]];
  const A = d[0] * d[0] + d[1] * d[1];
  const B = 2 * (f[0] * d[0] + f[1] * d[1]);
  const C = f[0] * f[0] + f[1] * f[1] - R * R;
  const disc = Math.sqrt(B * B - 4 * A * C);
  const t1 = (-B - disc) / (2 * A);
  const t2 = (-B + disc) / (2 * A);
  const t = t1 >= 0 && t1 <= 1 ? t1 : t2;
  return [a[0] + d[0] * t, a[1] + d[1] * t];
}

export const SYMBOL = (() => {
  const C: P = [32, 32];
  const R = 27; // rayon extérieur
  const r = 17; // rayon intérieur
  const rm = 22; // axe médian
  const a = 5.5; // demi-côté du carré, posé sur l'axe de l'anneau (apparaît en losange ◆)
  const gap = 2.5; // jeu constant entre le losange et les coupes de l'anneau
  const A = a + gap; // demi-largeur de la découpe
  const ang = (-45 * Math.PI) / 180;
  const ur: P = [Math.cos(ang), Math.sin(ang)]; // radial
  const ut: P = [-ur[1], ur[0]]; // tangentiel
  const D = add(C, mul(ur, rm));

  // Losange or : côtés parallèles aux axes radial et tangentiel en D.
  const corner = (i: number, j: number) => add(D, add(mul(ur, a * i), mul(ut, a * j)));
  const diamond = [corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)];
  const diamondPath = `M${diamond.map(fmt).join(" L")} Z`;

  // Coupes droites de l'anneau, parallèles aux côtés du losange, à ±A de son centre.
  const cut = (side: 1 | -1, radius: number) => {
    const base = add(D, mul(ut, A * side));
    return segCircle(add(base, mul(ur, -20)), add(base, mul(ur, 20)), C, radius);
  };
  const Po1 = cut(1, R);
  const Pi1 = cut(1, r);
  const Po2 = cut(-1, R);
  const Pi2 = cut(-1, r);

  // Anneau : grand arc extérieur d'une coupe à l'autre, coupe, grand arc intérieur retour, coupe.
  const ringPath = `M${fmt(Po1)} A${R} ${R} 0 1 1 ${fmt(Po2)} L${fmt(Pi2)} A${r} ${r} 0 1 0 ${fmt(Pi1)} Z`;

  return { viewBox: "0 0 64 64", size: 64, ringPath, diamondPath };
})();

/** Glyphes du lettrage, tracés au trait (épaisseur 8, extrémités franches). */
type Glyph = { width: number; stroke?: string[]; fill?: string[] };
const W = 8; // épaisseur du fût

const GLYPHS: Record<string, Glyph> = {
  P: { width: 27, stroke: ["M4 4 V44", "M4 8 H14 A9 9 0 0 1 14 26 H4"] },
  D: { width: 36, stroke: ["M4 4 V44", "M4 8 H16 A16 16 0 0 1 16 40 H4"] },
  // V plein : reprend, inversée, la construction du « A » de KSTA
  V: { width: 34, fill: ["M0 4 H9 L17 33 L25 4 H34 L21.5 44 H12.5 Z"] },
  "3": { width: 27, stroke: ["M3 8 H14 A8 8 0 0 1 14 24 H8", "M8 24 H15 A8 8 0 0 1 15 40 H3"] },
  "6": {
    width: 28,
    stroke: ["M24 8 H14 A10 10 0 0 0 4 18 V32", "M4 32 A8 8 0 0 0 12 40 H16 A8 8 0 0 0 16 24 H12 A8 8 0 0 0 4 32 Z"],
  },
  "0": { width: 28, stroke: ["M14 8 A10 10 0 0 1 24 18 V30 A10 10 0 0 1 4 30 V18 A10 10 0 0 1 14 8 Z"] },
};

const LETTER_GAP = 6;
const WORD_GAP = 14;

export type WordPart = { text: string; x: number; width: number };

/** Mise en page du mot « PDV 360 » : renvoie les fragments positionnés et la largeur totale. */
export function layoutWordmark() {
  const parts: { glyph: Glyph; x: number; group: "pdv" | "num" }[] = [];
  let x = 0;
  for (const ch of "PDV") {
    parts.push({ glyph: GLYPHS[ch], x, group: "pdv" });
    x += GLYPHS[ch].width + LETTER_GAP;
  }
  x += WORD_GAP - LETTER_GAP;
  for (const ch of "360") {
    parts.push({ glyph: GLYPHS[ch], x, group: "num" });
    x += GLYPHS[ch].width + LETTER_GAP;
  }
  const width = x - LETTER_GAP;
  return { parts, width, top: 4, bottom: 44, height: 40 };
}

export type Palette = { ring: string; diamond: string; pdv: string; num: string; text: string; subtle: string };

export const PALETTES: Record<"light" | "dark" | "mono" | "monoWhite", Palette> = {
  light: { ring: BRAND.navy, diamond: BRAND.gold, pdv: BRAND.navy, num: BRAND.blue, text: BRAND.navy, subtle: "#5B6B85" },
  dark: { ring: BRAND.white, diamond: BRAND.gold, pdv: BRAND.white, num: BRAND.blueOnDark, text: BRAND.white, subtle: "#AFC0DA" },
  mono: { ring: "#000000", diamond: "#000000", pdv: "#000000", num: "#000000", text: "#000000", subtle: "#000000" },
  monoWhite: { ring: "#FFFFFF", diamond: "#FFFFFF", pdv: "#FFFFFF", num: "#FFFFFF", text: "#FFFFFF", subtle: "#FFFFFF" },
};

/** Éléments SVG (chaîne) du symbole, à l'échelle `s`, placé en (x, y). */
export function symbolSvg(p: Palette, x = 0, y = 0, s = 1) {
  return (
    `<g transform="translate(${r3(x)} ${r3(y)}) scale(${r3(s)})">` +
    `<path d="${SYMBOL.ringPath}" fill="${p.ring}"/>` +
    `<path d="${SYMBOL.diamondPath}" fill="${p.diamond}"/>` +
    `</g>`
  );
}

/** Éléments SVG du lettrage à l'échelle `s` (hauteur de capitale = 40·s), haut des lettres en y. */
export function wordmarkSvg(p: Palette, x = 0, y = 0, s = 1) {
  const { parts } = layoutWordmark();
  let out = `<g transform="translate(${r3(x)} ${r3(y - 4 * s)}) scale(${r3(s)})">`;
  for (const part of parts) {
    const color = part.group === "pdv" ? p.pdv : p.num;
    out += `<g transform="translate(${part.x} 0)">`;
    for (const d of part.glyph.stroke ?? [])
      out += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${W}" stroke-linecap="butt" stroke-linejoin="miter"/>`;
    for (const d of part.glyph.fill ?? []) out += `<path d="${d}" fill="${color}"/>`;
    out += `</g>`;
  }
  return out + `</g>`;
}

export const GLYPH_STROKE = W;
export { GLYPHS };
