import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ReceiptSnapshot } from "@/lib/receipts/types";
import { ReceiptView } from "@/components/receipt/receipt-view";
import { ReceiptToolbar } from "@/components/receipt/receipt-toolbar";

export const metadata = { title: "Reçu" };

export default async function ReceiptPage({ params }: PageProps<"/recu/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const { rows } = await db.query(
    `SELECT r.id, r.number, r.snapshot, r.sha256, r.transaction_id, t.status
       FROM receipts r JOIN transactions t ON t.id = r.transaction_id
      WHERE r.id = $1 AND r.user_id = $2`,
    [id, user.id],
  );
  const r = rows[0];
  if (!r) notFound();
  const snapshot = r.snapshot as ReceiptSnapshot;
  const voided = r.status === "voided";
  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href={`/operations/${r.transaction_id}`} className="text-sm font-medium text-primary">
            ← Opération
          </Link>
          <ReceiptToolbar number={snapshot.number} format={snapshot.format} />
        </div>
        {voided && (
          <div className="bg-red-50 px-4 py-2 text-center text-sm text-red-800">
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
