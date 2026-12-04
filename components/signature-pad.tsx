"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Eraser } from "lucide-react";

export type SignaturePadHandle = { clear: () => void; isEmpty: () => boolean; toDataURL: () => string | null };

/** Zone de signature tactile / souris / stylet. Rien n'est jamais signé automatiquement. */
export const SignaturePad = forwardRef<SignaturePadHandle, { onChange?: (empty: boolean) => void; height?: number }>(
  function SignaturePad({ onChange, height = 200 }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawing = useRef(false);
    const last = useRef<{ x: number; y: number } | null>(null);
    const strokes = useRef(0);
    const [empty, setEmpty] = useState(true);

    const setup = useCallback(() => {
      const c = canvasRef.current;
      if (!c) return;
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      const rect = c.getBoundingClientRect();
      c.width = Math.round(rect.width * ratio);
      c.height = Math.round(rect.height * ratio);
      const ctx = c.getContext("2d")!;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#0b1b3f";
      ctx.lineWidth = 2.4;
      strokes.current = 0;
      setEmpty(true);
      onChange?.(true);
    }, [onChange]);

    useEffect(() => {
      setup();
      const onResize = () => {
        // Un redimensionnement efface la zone : on prévient plutôt que de déformer la signature.
        if (strokes.current === 0) setup();
      };
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }, [setup]);

    function pos(e: React.PointerEvent<HTMLCanvasElement>) {
      const r = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    useImperativeHandle(ref, () => ({
      clear: setup,
      isEmpty: () => strokes.current === 0,
      toDataURL: () => {
        const c = canvasRef.current;
        if (!c || strokes.current === 0) return null;
        // Fond blanc (impression thermique / PDF)
        const out = document.createElement("canvas");
        out.width = c.width;
        out.height = c.height;
        const ctx = out.getContext("2d")!;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(c, 0, 0);
        // Réduction raisonnable de la taille
        const maxW = 900;
        if (out.width > maxW) {
          const s = document.createElement("canvas");
          s.width = maxW;
          s.height = Math.round((out.height * maxW) / out.width);
          s.getContext("2d")!.drawImage(out, 0, 0, s.width, s.height);
          return s.toDataURL("image/png");
        }
        return out.toDataURL("image/png");
      },
    }));

    return (
      <div className="space-y-2">
        <div className="relative rounded-xl border-2 border-dashed border-primary/40 bg-white">
          <canvas
            ref={canvasRef}
            style={{ height, touchAction: "none" }}
            className="block w-full cursor-crosshair rounded-xl"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drawing.current = true;
              last.current = pos(e);
              const ctx = e.currentTarget.getContext("2d")!;
              ctx.beginPath();
              ctx.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2);
              ctx.fillStyle = "#0b1b3f";
              ctx.fill();
            }}
            onPointerMove={(e) => {
              if (!drawing.current || !last.current) return;
              const p = pos(e);
              const ctx = e.currentTarget.getContext("2d")!;
              ctx.beginPath();
              ctx.moveTo(last.current.x, last.current.y);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
              last.current = p;
            }}
            onPointerUp={() => {
              if (drawing.current) {
                strokes.current += 1;
                if (empty) {
                  setEmpty(false);
                  onChange?.(false);
                }
              }
              drawing.current = false;
              last.current = null;
            }}
            onPointerCancel={() => {
              drawing.current = false;
            }}
          />
          {empty && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground">
              Signez ici avec le doigt, un stylet ou la souris
            </div>
          )}
          <div className="pointer-events-none absolute right-4 bottom-8 left-4 border-b border-slate-300" />
        </div>
        <button type="button" onClick={setup} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
          <Eraser className="size-4" /> Effacer et recommencer
        </button>
      </div>
    );
  },
);
