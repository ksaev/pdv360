"use client";
import { useState } from "react";
import { Printer, FileDown, ImageDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FORMAT_LABELS, FORMAT_SIZE, type ReceiptFormat } from "@/lib/receipts/types";
import { exportReceipt, printReceipt } from "@/lib/receipts/client-export";

export function ReceiptToolbar({ number, format, targetId = "receipt" }: { number: string; format: ReceiptFormat; targetId?: string }) {
  const [busy, setBusy] = useState(false);
  async function run(kind: "png" | "pdf") {
    const el = document.getElementById(targetId);
    if (!el) return;
    setBusy(true);
    try {
      await exportReceipt(el, kind, number, FORMAT_SIZE[format]);
    } catch (e) {
      console.error(e);
      toast.error("Export impossible");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="hidden text-xs text-muted-foreground sm:inline">{FORMAT_LABELS[format]}</span>
      <Button onClick={() => printReceipt(targetId, format)} className="h-10">
        <Printer /> Imprimer
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => run("pdf")} className="h-10">
        <FileDown /> PDF
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => run("png")} className="h-10">
        <ImageDown /> PNG
      </Button>
    </div>
  );
}
