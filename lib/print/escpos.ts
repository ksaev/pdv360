// Encodeur ESC/POS minimal et pur (aucune dépendance navigateur) — testable unitairement.
// Commandes utilisées : ESC @, ESC t, ESC a, ESC E, GS !, ESC d, GS ( k (QR), GS v 0 (image), GS V (coupe).
// Compatibilité : jeu de commandes Epson ESC/POS standard. Les imprimantes « compatibles »
// n'implémentent pas toutes GS ( k ou GS V : faire un essai avec la page de test.

export type Charset = "ascii" | "cp850";
export type PaperWidth = 58 | 80;

/** Nombre de caractères par ligne en police A (12×24) — valeurs usuelles. */
export const COLUMNS: Record<PaperWidth, number> = { 58: 32, 80: 48 };
/** Largeur imprimable en points (203 dpi) — valeurs usuelles. */
export const DOTS: Record<PaperWidth, number> = { 58: 384, 80: 576 };

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

// Correspondance Unicode → page de codes PC850 (caractères français et usuels).
const CP850: Record<string, number> = {
  "Ç": 0x80, "ü": 0x81, "é": 0x82, "â": 0x83, "ä": 0x84, "à": 0x85, "ç": 0x87, "ê": 0x88, "ë": 0x89, "è": 0x8a,
  "ï": 0x8b, "î": 0x8c, "Ä": 0x8e, "É": 0x90, "ô": 0x93, "ö": 0x94, "û": 0x96, "ù": 0x97, "Ö": 0x99, "Ü": 0x9a,
  "°": 0xf8, "À": 0xb7, "Â": 0xb6, "Ê": 0xd2, "Ë": 0xd3, "È": 0xd4, "Î": 0xd7, "Ï": 0xd8, "Ô": 0xe2, "Û": 0xea, "Ù": 0xeb,
  "«": 0xae, "»": 0xaf, "·": 0xfa,
};

/** Remplace les caractères hors ASCII par un équivalent lisible. */
export function transliterate(s: string): string {
  return s
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/→/g, "->")
    .replace(/·/g, "-")
    .replace(/°/g, "o")
    .replace(/€/g, "EUR")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

export function encodeText(s: string, charset: Charset): number[] {
  const out: number[] = [];
  if (charset === "ascii") {
    for (const ch of transliterate(s)) out.push(ch.charCodeAt(0));
    return out;
  }
  // cp850 : on garde les lettres accentuées connues, le reste est translittéré.
  const pre = s
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/→/g, "->");
  for (const ch of pre) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) out.push(code);
    else if (ch === "\n") out.push(LF);
    else if (CP850[ch] !== undefined) out.push(CP850[ch]);
    else for (const c of transliterate(ch)) out.push(c.charCodeAt(0));
  }
  return out;
}

/** Découpe un texte en lignes de `width` caractères maximum (coupure aux espaces). */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!line) line = word;
      else if (line.length + 1 + word.length <= width) line += " " + word;
      else {
        lines.push(line);
        line = word;
      }
      while (line.length > width) {
        lines.push(line.slice(0, width));
        line = line.slice(width);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** « Libellé ........ valeur » sur une ligne, ou sur deux si trop long. */
export function labelValue(label: string, value: string, width: number): string[] {
  const l = label.replace(/[\u00a0\u202f]/g, " ");
  const v = value.replace(/[\u00a0\u202f]/g, " ");
  if (l.length + 1 + v.length <= width) return [l + " ".repeat(width - l.length - v.length) + v];
  return [...wrap(l, width), ...wrap(v, width).map((x) => " ".repeat(Math.max(0, width - x.length)) + x)];
}

export class EscPos {
  private bytes: number[] = [];
  constructor(
    readonly paper: PaperWidth = 58,
    readonly charset: Charset = "ascii",
  ) {
    this.raw(ESC, 0x40); // initialisation
    if (charset === "cp850") this.raw(ESC, 0x74, 2); // ESC t 2 : PC850 (table Epson standard)
  }
  get columns() {
    return COLUMNS[this.paper];
  }
  raw(...b: number[]) {
    for (const x of b) this.bytes.push(x & 0xff);
    return this;
  }
  align(a: "left" | "center" | "right") {
    return this.raw(ESC, 0x61, a === "left" ? 0 : a === "center" ? 1 : 2);
  }
  bold(on: boolean) {
    return this.raw(ESC, 0x45, on ? 1 : 0);
  }
  /** Taille : 1 = normale, 2 = double hauteur et largeur. */
  size(w: 1 | 2, h: 1 | 2 = w) {
    return this.raw(GS, 0x21, ((w - 1) << 4) | (h - 1));
  }
  text(s: string) {
    this.bytes.push(...encodeText(s, this.charset));
    return this;
  }
  line(s = "") {
    return this.text(s).raw(LF);
  }
  /** Texte long, découpé à la largeur du papier (tenir compte de la taille de police). */
  para(s: string, scale: 1 | 2 = 1) {
    for (const l of wrap(s.replace(/[\u00a0\u202f]/g, " "), Math.floor(this.columns / scale))) this.line(l);
    return this;
  }
  rule(ch = "-") {
    return this.line(ch.repeat(this.columns));
  }
  pair(label: string, value: string) {
    for (const l of labelValue(label, value, this.columns)) this.line(l);
    return this;
  }
  feed(n = 1) {
    return this.raw(ESC, 0x64, Math.max(0, Math.min(255, n)));
  }
  /** QR code natif (GS ( k, modèle 2). module : 1–16 points ; correction M. */
  qr(data: string, module = 6) {
    const d = Array.from(new TextEncoder().encode(data));
    const len = d.length + 3;
    this.raw(GS, 0x28, 0x6b, 4, 0, 49, 65, 50, 0); // modèle 2
    this.raw(GS, 0x28, 0x6b, 3, 0, 49, 67, Math.max(1, Math.min(16, module))); // taille du module
    this.raw(GS, 0x28, 0x6b, 3, 0, 49, 69, 49); // correction M
    this.raw(GS, 0x28, 0x6b, len & 0xff, (len >> 8) & 0xff, 49, 80, 48, ...d); // stockage
    this.raw(GS, 0x28, 0x6b, 3, 0, 49, 81, 48); // impression
    return this;
  }
  /** Image raster (GS v 0) : `bits` = lignes de `widthBytes` octets, 1 = point noir. */
  raster(bits: Uint8Array, widthBytes: number, height: number) {
    this.raw(GS, 0x76, 0x30, 0, widthBytes & 0xff, (widthBytes >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff);
    for (const b of bits) this.bytes.push(b);
    return this;
  }
  /** Avance puis coupe partielle (ignorée par les imprimantes sans massicot). */
  cut() {
    return this.feed(3).raw(GS, 0x56, 66, 0);
  }
  build(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/**
 * Convertit des pixels RGBA en raster 1 bit (seuil sur la luminance, fond transparent = blanc).
 * `width` doit être un multiple de 8 (sinon complété).
 */
export function rgbaToRaster(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, threshold = 160) {
  const widthBytes = Math.ceil(width / 8);
  const bits = new Uint8Array(widthBytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = rgba[i + 3] / 255;
      const lum = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
      if (lum < threshold) bits[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { bits, widthBytes, height };
}
