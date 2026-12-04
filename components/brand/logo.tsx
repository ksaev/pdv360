// Logo PDV 360 rendu en SVG inline, à partir de la même géométrie que les fichiers de marque.
import { GLYPH_STROKE, layoutWordmark, PALETTES, SYMBOL } from "@/lib/brand/geometry";
import { cn } from "@/lib/utils";

type Tone = "light" | "dark" | "mono" | "monoWhite";

export function BrandSymbol({
  tone = "light",
  className,
  style,
  title = "PDV 360",
}: {
  tone?: Tone;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}) {
  const p = PALETTES[tone];
  return (
    <svg viewBox={SYMBOL.viewBox} className={cn("shrink-0", className)} style={style} role="img" aria-label={title}>
      <path d={SYMBOL.ringPath} fill={p.ring} />
      <path d={SYMBOL.diamondPath} fill={p.diamond} />
    </svg>
  );
}

const WM = layoutWordmark();

export function BrandWordmark({ tone = "light", className }: { tone?: Tone; className?: string }) {
  const p = PALETTES[tone];
  return (
    <svg viewBox={`0 4 ${WM.width} 40`} className={cn("shrink-0", className)} role="img" aria-label="PDV 360">
      {WM.parts.map((part, i) => {
        const color = part.group === "pdv" ? p.pdv : p.num;
        return (
          <g key={i} transform={`translate(${part.x} 0)`}>
            {part.glyph.stroke?.map((d, j) => (
              <path key={j} d={d} fill="none" stroke={color} strokeWidth={GLYPH_STROKE} strokeLinecap="butt" strokeLinejoin="miter" />
            ))}
            {part.glyph.fill?.map((d, j) => <path key={`f${j}`} d={d} fill={color} />)}
          </g>
        );
      })}
    </svg>
  );
}

/** Logo horizontal (symbole + lettrage), sans slogan. Hauteur pilotée par className (ex. h-8). */
export function BrandLogo({ tone = "light", className, withPublisher = false }: { tone?: Tone; className?: string; withPublisher?: boolean }) {
  const sub = tone === "dark" || tone === "monoWhite" ? "text-white/70" : "text-[#5B6B85]";
  return (
    <span className={cn("inline-flex items-center gap-[0.45em]", className)}>
      <BrandSymbol tone={tone} className="h-full w-auto" />
      <span className="flex h-full flex-col justify-center gap-[0.12em]">
        <BrandWordmark tone={tone} className="h-[42%] w-auto" />
        {withPublisher && <span className={cn("text-[0.22em] font-semibold leading-none tracking-[0.14em] uppercase", sub)}>by KSTA GROUP</span>}
      </span>
    </span>
  );
}
