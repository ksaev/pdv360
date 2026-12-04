import Link from "next/link";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/tenancy/context";
import { db } from "@/lib/db";
import type { ReceiptSnapshot } from "@/lib/receipts/types";
import { ReceiptView } from "@/components/receipt/receipt-view";
import { ReceiptToolbar } from "@/components/receipt/receipt-toolbar";
import { ThermalPrint } from "@/components/receipt/thermal-print";

export const metadata = { title: "Reçu" };

export default async function ReceiptPage({ params }: PageProps<"/recu/[id]">) {
  const ctx = await requireContext();
  const { id } = await params;
  const { rows } = await db.query(
    `SELECT r.id, r.number, r.snapshot, r.sha256, r.transaction_id, t.status
       FROM receipts r JOIN transactions t ON t.id = r.transaction_id
      WHERE r.id = $1 AND r.org_id = $2`,
    [id, ctx.orgId],
  );
  const r = rows[0];
  if (!r) notFound();
  const snapshot = r.snapshot as ReceiptSnapshot;
  const voided = r.status === "voided";
  return (
    <div className="min-h-dvh bg-muted print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href={`/operations/${r.transaction_id}`} className="text-sm font-medium text-primary">
            ← Opération
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <ReceiptToolbar number={snapshot.number} format={snapshot.format} />
            <ThermalPrint snapshot={snapshot} fingerprint={r.sha256} voided={voided} />
          </div>
        </div>
        {voided && (
          <div className="bg-danger-soft px-4 py-2 text-center text-sm text-danger">
            L&apos;opération a été annulée après l&apos;émission : le reçu original est conservé avec la mention « annulée ».
          </div>
        )}
      </div>
      <div className="flex justify-center overflow-x-auto px-4 py-8 print:block print:p-0">
        <div className="shadow-xl print:shadow-none" id="receipt-frame">
          <ReceiptView snapshot={snapshot} fingerprint={r.sha256} voided={voided} />
        </div>
      </div>
    </div>
  );
}
