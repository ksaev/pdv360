// QR code rendu en SVG pur (serveur ou client), sans image intermédiaire : net à toute échelle et à l'impression.
import QRCode from "qrcode";

export function qrPath(text: string): { size: number; d: string } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const data = qr.modules.data;
  let d = "";
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (data[y * n + x]) {
        let w = 1;
        while (x + w < n && data[y * n + x + w]) w++;
        d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`;
        x += w;
      } else x++;
    }
  }
  return { size: n + 8, d }; // marge de 4 modules (zone de silence)
}

export function QrSvg({ text, size, className }: { text: string; size: string | number; className?: string }) {
  const { size: n, d } = qrPath(text);
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} className={className} shapeRendering="crispEdges" role="img" aria-label="QR code de vérification">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
