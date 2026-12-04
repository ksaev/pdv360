// Génère toute l'identité PDV 360 à partir de lib/brand/geometry.ts :
//   public/brand/{logo,icons,favicon,app,exports,ksta}
// SVG vectoriels, PNG transparents haute résolution, PDF vectoriels, favicon.ico.
// Usage : pnpm run brand
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { BRAND, GLYPH_STROKE, layoutWordmark, PALETTES, SYMBOL, type Palette } from "../lib/brand/geometry";

const OUT = join(process.cwd(), "public", "brand");
const FONT = "Montserrat, 'Segoe UI', Arial, Helvetica, sans-serif";

// ---------------------------------------------------------------- scène
type Item =
  | { k: "path"; d: string; fill?: string; stroke?: string; sw?: number; x: number; y: number; s: number }
  | { k: "rect"; x: number; y: number; w: number; h: number; rx: number; fill: string }
  | { k: "text"; text: string; x: number; y: number; size: number; fill: string; weight: number; anchor: "start" | "middle"; fit?: number; spacing?: number };
type Scene = { w: number; h: number; items: Item[] };

function symbolItems(p: Palette, x: number, y: number, s: number): Item[] {
  return [
    { k: "path", d: SYMBOL.ringPath, fill: p.ring, x, y, s },
    { k: "path", d: SYMBOL.diamondPath, fill: p.diamond, x, y, s },
  ];
}

/** Lettrage : (x, y) = coin haut-gauche des capitales ; s = échelle (capitale = 40·s). */
function wordItems(p: Palette, x: number, y: number, s: number): Item[] {
  const out: Item[] = [];
  const { parts } = layoutWordmark();
  for (const part of parts) {
    const color = part.group === "pdv" ? p.pdv : p.num;
    const ox = x + part.x * s;
    const oy = y - 4 * s;
    for (const d of part.glyph.stroke ?? []) out.push({ k: "path", d, stroke: color, sw: GLYPH_STROKE, x: ox, y: oy, s });
    for (const d of part.glyph.fill ?? []) out.push({ k: "path", d, fill: color, x: ox, y: oy, s });
  }
  return out;
}

const WM = layoutWordmark();

// KSTA : symbole fourni, proportions d'origine (390 × 295), jamais déformé.
const KSTA_A = "M195 0 L390 295 L320 295 L195 111 L70 295 L0 295 Z";
const KSTA_T = "M191 194 L261 295 L120 295 Z";
function kstaItems(mono: string | null, x: number, y: number, height: number): Item[] {
  const s = height / 295;
  return [
    { k: "path", d: KSTA_A, fill: mono ?? "#0B2350", x, y, s },
    { k: "path", d: KSTA_T, fill: mono ?? "#E8B21A", x, y, s },
  ];
}

// ---------------------------------------------------------------- compositions
function horizontal(p: Palette, tagline: boolean): Scene {
  const ws = 0.6; // capitale 24 pour un symbole de 64
  const wx = 64 + 16;
  const wW = WM.width * ws;
  const items = [...symbolItems(p, 0, 0, 1)];
  if (!tagline) {
    items.push(...wordItems(p, wx, 20, ws));
    return { w: Math.ceil(wx + wW), h: 64, items };
  }
  items.push(...wordItems(p, wx, 12, ws));
  items.push({ k: "text", text: BRAND.tagline, x: wx, y: 51, size: 7.2, fill: p.subtle, weight: 500, anchor: "start", fit: wW });
  return { w: Math.ceil(wx + wW), h: 64, items };
}

function vertical(p: Palette, tagline: boolean): Scene {
  const ws = 0.6;
  const wW = WM.width * ws;
  const W = Math.ceil(wW + 8);
  const cx = W / 2;
  const items = [...symbolItems(p, cx - 40, 0, 1.25)]; // symbole 80
  items.push(...wordItems(p, cx - wW / 2, 96, ws));
  if (!tagline) return { w: W, h: 120, items };
  items.push({ k: "text", text: BRAND.tagline, x: cx, y: 136, size: 7.2, fill: p.subtle, weight: 500, anchor: "middle", fit: wW });
  return { w: W, h: 142, items };
}

function symbolOnly(p: Palette): Scene {
  return { w: 64, h: 64, items: symbolItems(p, 0, 0, 1) };
}

/** Icône d'application : carré arrondi bleu nuit, symbole clair. */
function appIcon(size: number, opts: { maskable?: boolean; rounded?: boolean } = {}): Scene {
  const p = PALETTES.dark;
  const ratio = opts.maskable ? 0.52 : 0.64; // zone de sécurité des icônes masquables : 80 %
  const sym = size * ratio;
  const o = (size - sym) / 2;
  return {
    w: size,
    h: size,
    items: [
      { k: "rect", x: 0, y: 0, w: size, h: size, rx: opts.rounded === false || opts.maskable ? 0 : size * 0.22, fill: BRAND.navy },
      ...symbolItems(p, o, o, sym / 64),
    ],
  };
}

/** Favicon : symbole seul, légèrement épaissi par le fond pour la lisibilité en 16 px. */
function favicon(): Scene {
  return {
    w: 64,
    h: 64,
    items: [{ k: "rect", x: 0, y: 0, w: 64, h: 64, rx: 14, fill: BRAND.navy }, ...symbolItems(PALETTES.dark, 4, 4, 56 / 64)],
  };
}

/** Signature éditeur « by KSTA GROUP ». */
function byKsta(mono: string | null, textColor: string): Scene {
  const items: Item[] = [
    { k: "text", text: "by", x: 0, y: 17, size: 11, fill: textColor, weight: 500, anchor: "start" },
    ...kstaItems(mono, 18, 4, 16),
    { k: "text", text: "KSTA GROUP", x: 44, y: 17, size: 12, fill: textColor, weight: 700, anchor: "start", spacing: 1.2 },
  ];
  return { w: 136, h: 24, items };
}

/** En-tête de reçu thermique : monochrome noir, sans or ni dégradé (impression 1 bit). */
function receiptHeader(): Scene {
  const p = PALETTES.mono;
  const ws = 0.5;
  const wW = WM.width * ws;
  const W = Math.ceil(48 + 10 + wW);
  return {
    w: W,
    h: 48,
    items: [
      ...symbolItems(p, 0, 0, 0.75),
      ...wordItems(p, 58, 8, ws),
      { k: "text", text: "by KSTA GROUP", x: 58, y: 44, size: 8, fill: "#000000", weight: 600, anchor: "start", spacing: 0.8 },
    ],
  };
}

// ---------------------------------------------------------------- rendus
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function toSvg(sc: Scene, title: string, bg?: string): string {
  let body = bg ? `<rect width="100%" height="100%" fill="${bg}"/>` : "";
  for (const it of sc.items) {
    if (it.k === "rect") body += `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="${it.rx}" fill="${it.fill}"/>`;
    else if (it.k === "path") {
      const paint = it.stroke
        ? `fill="none" stroke="${it.stroke}" stroke-width="${it.sw}" stroke-linecap="butt" stroke-linejoin="miter"`
        : `fill="${it.fill}"`;
      const tr = it.x || it.y || it.s !== 1 ? ` transform="translate(${+it.x.toFixed(3)} ${+it.y.toFixed(3)}) scale(${+it.s.toFixed(5)})"` : "";
      body += `<path${tr} d="${it.d}" ${paint}/>`;
    } else {
      const fit = it.fit ? ` textLength="${it.fit.toFixed(2)}" lengthAdjust="spacingAndGlyphs"` : "";
      const sp = it.spacing ? ` letter-spacing="${it.spacing}"` : "";
      body += `<text x="${it.x.toFixed(2)}" y="${it.y}" font-family="${FONT}" font-size="${it.size}" font-weight="${it.weight}" fill="${it.fill}" text-anchor="${it.anchor}"${fit}${sp}>${esc(it.text)}</text>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sc.w} ${sc.h}" width="${sc.w}" height="${sc.h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>${body}</svg>\n`;
}

function toPng(svg: string, width: number): Buffer {
  const r = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: { loadSystemFonts: true, defaultFontFamily: "Arial" },
    background: "rgba(0,0,0,0)",
  });
  return Buffer.from(r.render().asPng());
}

function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

async function toPdf(sc: Scene, title: string): Promise<Buffer> {
  const k = 4; // 1 unité = 4 pt
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor("KSTA GROUP");
  doc.setCreator("PDV 360 — scripts/brand.ts");
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontR = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([sc.w * k, sc.h * k]);
  const H = sc.h * k;
  for (const it of sc.items) {
    if (it.k === "rect") {
      const r = it.rx;
      // Rectangle arrondi en tracé SVG
      const d = `M${r} 0 H${it.w - r} A${r} ${r} 0 0 1 ${it.w} ${r} V${it.h - r} A${r} ${r} 0 0 1 ${it.w - r} ${it.h} H${r} A${r} ${r} 0 0 1 0 ${it.h - r} V${r} A${r} ${r} 0 0 1 ${r} 0 Z`;
      page.drawSvgPath(d, { x: it.x * k, y: H - it.y * k, scale: k, color: hex(it.fill), borderWidth: 0 });
    } else if (it.k === "path") {
      if (it.stroke)
        page.drawSvgPath(it.d, { x: it.x * k, y: H - it.y * k, scale: it.s * k, borderColor: hex(it.stroke), borderWidth: it.sw, borderLineCap: 0 });
      else page.drawSvgPath(it.d, { x: it.x * k, y: H - it.y * k, scale: it.s * k, color: hex(it.fill!), borderWidth: 0 });
    } else {
      const f = it.weight >= 600 ? font : fontR;
      let size = it.size * k;
      let w = f.widthOfTextAtSize(it.text, size);
      if (it.fit) {
        size = size * ((it.fit * k) / w);
        w = it.fit * k;
      }
      const x = it.anchor === "middle" ? it.x * k - w / 2 : it.x * k;
      page.drawText(it.text, { x, y: H - it.y * k, size, font: f, color: hex(it.fill) });
    }
  }
  return Buffer.from(await doc.save());
}

/** favicon.ico contenant des PNG 16, 32, 48. */
function ico(pngs: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach((p, i) => {
    const o = i * 16;
    dir.writeUInt8(p.size >= 256 ? 0 : p.size, o);
    dir.writeUInt8(p.size >= 256 ? 0 : p.size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(p.data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += p.data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

// ---------------------------------------------------------------- écriture
function write(rel: string, data: string | Buffer) {
  const f = join(OUT, rel);
  mkdirSync(join(f, ".."), { recursive: true });
  writeFileSync(f, data);
  return rel;
}

async function main() {
  const written: string[] = [];
  const variants: [string, Palette, string?][] = [
    ["clair", PALETTES.light],
    ["sombre", PALETTES.dark, BRAND.navy],
    ["mono-noir", PALETTES.mono],
    ["mono-blanc", PALETTES.monoWhite, "#000000"],
  ];

  for (const [name, p, previewBg] of variants) {
    const scenes: [string, Scene][] = [
      [`logo/pdv360-horizontal-${name}`, horizontal(p, true)],
      [`logo/pdv360-horizontal-sans-slogan-${name}`, horizontal(p, false)],
      [`logo/pdv360-vertical-${name}`, vertical(p, true)],
      [`logo/pdv360-vertical-sans-slogan-${name}`, vertical(p, false)],
      [`logo/pdv360-symbole-${name}`, symbolOnly(p)],
    ];
    for (const [rel, sc] of scenes) {
      const svg = toSvg(sc, "PDV 360 by KSTA GROUP");
      written.push(write(`${rel}.svg`, svg));
      written.push(write(`exports/${rel.split("/")[1]}.png`, toPng(svg, rel.includes("symbole") ? 1024 : 2400)));
      written.push(write(`exports/${rel.split("/")[1]}.pdf`, await toPdf(sc, "PDV 360")));
      if (previewBg) void previewBg; // les fonds ne sont jamais intégrés aux fichiers transparents
    }
  }

  // Icônes d'application
  const iconSvg = toSvg(appIcon(512), "PDV 360");
  written.push(write("app/pdv360-icone-app.svg", iconSvg));
  const maskSvg = toSvg(appIcon(512, { maskable: true }), "PDV 360");
  written.push(write("app/pdv360-icone-maskable.svg", maskSvg));
  for (const s of [1024, 512, 192, 180]) written.push(write(`icons/icon-${s}.png`, toPng(iconSvg, s)));
  for (const s of [512, 192]) written.push(write(`icons/maskable-${s}.png`, toPng(maskSvg, s)));
  written.push(write("icons/apple-touch-icon.png", toPng(toSvg(appIcon(180, { rounded: false }), "PDV 360"), 180)));

  // Favicon
  const favSvg = toSvg(favicon(), "PDV 360");
  written.push(write("favicon/favicon.svg", favSvg));
  const favPngs = [16, 32, 48].map((s) => ({ size: s, data: toPng(favSvg, s) }));
  for (const f of favPngs) written.push(write(`favicon/favicon-${f.size}.png`, f.data));
  written.push(write("favicon/favicon.ico", ico(favPngs)));

  // Reçus et signature éditeur
  const rcpt = toSvg(receiptHeader(), "PDV 360 by KSTA GROUP");
  written.push(write("logo/pdv360-recu-thermique.svg", rcpt));
  written.push(write("exports/pdv360-recu-thermique.png", toPng(rcpt, 576))); // 72 mm à 203 dpi
  for (const [name, mono, color] of [
    ["couleur", null, BRAND.navy],
    ["sombre", "#FFFFFF", "#FFFFFF"],
    ["mono-noir", "#000000", "#000000"],
  ] as const) {
    const svg = toSvg(byKsta(mono, color), "by KSTA GROUP");
    written.push(write(`logo/by-ksta-group-${name}.svg`, svg));
    written.push(write(`exports/by-ksta-group-${name}.png`, toPng(svg, 1088)));
  }

  // Logo KSTA fourni, recopié sans modification (référence éditeur)
  const kstaDir = join(process.env.USERPROFILE ?? "", "Downloads", "KSTA GROUP", "Icone");
  try {
    written.push(write("ksta/symbole-ksta.svg", readFileSync(join(kstaDir, "symbole-ksta.svg"))));
  } catch {
    /* référence facultative */
  }

  // Icônes à la racine de l'app (Next.js : app/icon.svg, app/favicon.ico, app/apple-icon.png)
  const appDir = join(process.cwd(), "app");
  writeFileSync(join(appDir, "icon.svg"), favSvg);
  writeFileSync(join(appDir, "favicon.ico"), ico(favPngs));
  writeFileSync(join(appDir, "apple-icon.png"), toPng(toSvg(appIcon(180, { rounded: false }), "PDV 360"), 180));

  console.log(`${written.length} fichiers générés dans public/brand/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
