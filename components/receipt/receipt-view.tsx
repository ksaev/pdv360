// Rendu d'un reçu à partir d'un instantané figé. Composant pur (serveur ou client).
import type { CSSProperties } from "react";
import { FORMAT_SIZE, type ReceiptSnapshot } from "@/lib/receipts/types";
import { formatReceiptDate, receiptRows } from "@/lib/receipts/rows";
import { BrandSymbol } from "@/components/brand/logo";
import { QrSvg } from "./qr";

export function ReceiptView({
  snapshot,
  fingerprint,
  voided = false,
  id = "receipt",
}: {
  snapshot: ReceiptSnapshot;
  fingerprint?: string;
  voided?: boolean;
  id?: string;
}) {
  const c = snapshot.config;
  const size = FORMAT_SIZE[snapshot.format];
  const thermal = snapshot.format === "58mm" || snapshot.format === "80mm";
  const narrow = snapshot.format === "58mm";
  const rows = receiptRows(snapshot);
  // Une signature réellement recueillie est toujours reproduite sur le reçu.
  const showSignature = c.showSignature || snapshot.signatures.length > 0;

  const page: CSSProperties = {
    width: `${size.width}mm`,
    minHeight: size.height ? `${size.height}mm` : undefined,
    padding: `${size.padding}mm`,
    boxSizing: "border-box",
    background: "#fff",
    color: c.textColor,
    fontSize: `${c.fontSize}px`,
    lineHeight: 1.35,
    fontFamily: thermal ? "ui-monospace, 'Courier New', monospace" : "Inter, Arial, sans-serif",
    position: "relative",
    overflow: "hidden",
  };
  const sep: CSSProperties = { borderTop: thermal ? "1px dashed #000" : `1px solid ${c.accentColor}33`, margin: "2mm 0" };

  return (
    <div id={id} style={page} data-format={snapshot.format}>
      {voided && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            pointerEvents: "none",
            zIndex: 2,
          }}
        >
          <div
            style={{
              transform: "rotate(-28deg)",
              border: "3px solid #b91c1c",
              color: "#b91c1c",
              fontWeight: 800,
              fontSize: thermal ? 22 : 48,
              padding: "2mm 4mm",
              opacity: 0.85,
              background: "#ffffffcc",
            }}
          >
            OPÉRATION ANNULÉE
          </div>
        </div>
      )}

      {snapshot.provisional && (
        <div style={{ border: "1.5px dashed #000", padding: "1.5mm", textAlign: "center", fontWeight: 800, marginBottom: "2mm", fontSize: "0.95em" }}>
          REÇU PROVISOIRE
          <div style={{ fontWeight: 500, fontSize: "0.85em" }}>Opération enregistrée sur l&apos;appareil, en attente de synchronisation. Non vérifiable tant qu&apos;elle n&apos;est pas synchronisée.</div>
        </div>
      )}

      <header style={{ textAlign: "center" }}>
        {c.logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={c.logo}
            alt=""
            style={{ maxWidth: thermal ? "60%" : "35mm", maxHeight: thermal ? "18mm" : "22mm", margin: "0 auto 2mm", display: "block", objectFit: "contain" }}
          />
        )}
        <div style={{ fontWeight: 800, fontSize: `${c.titleSize}px`, color: thermal ? "#000" : c.primaryColor, letterSpacing: "0.01em" }}>
          {c.businessName}
        </div>
        {c.contact && <div style={{ whiteSpace: "pre-line", fontSize: "0.9em", opacity: 0.85 }}>{c.contact}</div>}
      </header>

      <div style={sep} />
      <div
        style={{
          textAlign: "center",
          fontWeight: 800,
          fontSize: `${Math.round(c.titleSize * 0.95)}px`,
          ...(thermal
            ? {}
            : { background: c.accentColor, color: "#fff", padding: "2mm", borderRadius: "1.5mm", marginTop: "2mm" }),
        }}
      >
        {c.title}
      </div>
      {c.showReceiptNumber && (
        <div style={{ textAlign: "center", fontSize: "0.9em", marginTop: "1mm" }}>
          N° {snapshot.number} · émis le {formatReceiptDate(snapshot.issuedAt)}
        </div>
      )}
      <div style={sep} />

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {rows.map((r, i) =>
            r.emphasis ? (
              <tr key={i}>
                <td colSpan={2} style={{ padding: "1.5mm 0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "2mm", flexWrap: narrow ? "wrap" : "nowrap" }}>
                    <span style={{ fontWeight: 700 }}>{r.label}</span>
                    <span
                      style={{
                        fontWeight: 800,
                        fontSize: `${r.key === "amount" ? c.amountSize : Math.round(c.amountSize * 0.8)}px`,
                        color: thermal ? "#000" : c.primaryColor,
                        marginLeft: "auto",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {r.value}
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              <tr key={i}>
                <td style={{ padding: "0.6mm 2mm 0.6mm 0", verticalAlign: "top", opacity: 0.8, whiteSpace: "nowrap" }}>{r.label}</td>
                <td style={{ padding: "0.6mm 0", textAlign: "right", fontWeight: 600, wordBreak: "break-word" }}>{r.value}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>

      {c.mentions && (
        <>
          <div style={sep} />
          <div style={{ whiteSpace: "pre-line", fontSize: "0.9em" }}>{c.mentions}</div>
        </>
      )}

      {(showSignature || c.showOwnerSignature) && (
        <>
          <div style={sep} />
          <div style={{ display: "flex", gap: "4mm", flexDirection: thermal ? "column" : "row" }}>
            {showSignature && (
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "0.85em", fontWeight: 700 }}>{c.signatureLabel}</div>
                {snapshot.signatures.length > 0 ? (
                  snapshot.signatures.map((s, i) => (
                    <div key={i} style={{ marginTop: "1mm" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.dataUrl} alt={`Signature de ${s.signerName}`} style={{ width: "100%", maxHeight: thermal ? "22mm" : "28mm", objectFit: "contain", display: "block" }} />
                      <div style={{ fontSize: "0.8em" }}>
                        {s.signerName}
                        {s.signerRole ? ` (${s.signerRole})` : ""} — {formatReceiptDate(s.signedAt)}
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={{ height: thermal ? "14mm" : "18mm", borderBottom: "1px solid #999" }} />
                )}
              </div>
            )}
            {c.showOwnerSignature && (
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "0.85em", fontWeight: 700 }}>Pour {c.businessName}</div>
                <div style={{ height: thermal ? "14mm" : "18mm", borderBottom: "1px solid #999" }} />
              </div>
            )}
          </div>
        </>
      )}

      {snapshot.verify && (
        <>
          <div style={sep} />
          <div style={{ display: "flex", gap: "3mm", alignItems: "center", flexDirection: narrow ? "column" : "row", textAlign: narrow ? "center" : "left" }}>
            <QrSvg text={snapshot.verify.url} size={thermal ? (narrow ? "26mm" : "28mm") : "26mm"} />
            <div style={{ fontSize: "0.8em", lineHeight: 1.3 }}>
              <div style={{ fontWeight: 700 }}>Vérifier ce reçu</div>
              <div style={{ wordBreak: "break-all" }}>{snapshot.verify.url.replace(/^https?:\/\//, "")}</div>
              <div style={{ marginTop: "1mm", opacity: 0.85 }}>
                Le QR code atteste que ce reçu correspond à un enregistrement PDV 360. Il ne prouve pas l&apos;exécution du transfert par l&apos;opérateur.
              </div>
            </div>
          </div>
        </>
      )}

      <div style={sep} />
      {c.footer && <div style={{ textAlign: "center", whiteSpace: "pre-line", fontWeight: 600 }}>{c.footer}</div>}
      {c.showFingerprint && fingerprint && (
        <div style={{ textAlign: "center", fontSize: "0.75em", opacity: 0.7, marginTop: "1.5mm", wordBreak: "break-all" }}>
          Empreinte {fingerprint.slice(0, 16).toUpperCase()}
        </div>
      )}
      {snapshot.v === 2 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "1.2mm", marginTop: "2mm", fontSize: "0.72em", opacity: 0.8 }}>
          <BrandSymbol tone={thermal ? "mono" : "light"} style={{ width: "3.6mm", height: "3.6mm" }} />
          <span>
            Émis avec <b>PDV 360</b> · by KSTA GROUP
          </span>
        </div>
      )}
    </div>
  );
}
