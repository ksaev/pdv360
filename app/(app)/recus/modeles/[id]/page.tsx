import { notFound } from "next/navigation";
import { requireContext } from "@/lib/tenancy/context";
import { db } from "@/lib/db";
import { normalizeConfig, type ReceiptFormat, type ReceiptKind } from "@/lib/receipts/types";
import { TemplateEditor } from "./template-editor";

export const metadata = { title: "Éditeur de reçu" };

export default async function TemplatePage({ params }: PageProps<"/recus/modeles/[id]">) {
  const ctx = await requireContext("settings.manage");
  const { id } = await params;
  const { rows } = await db.query(
    `SELECT id, name, receipt_kind, format, config, is_default, version, archived FROM receipt_templates WHERE id = $1 AND org_id = $2`,
    [id, ctx.orgId],
  );
  const t = rows[0];
  if (!t) notFound();
  return (
    <TemplateEditor
      id={t.id}
      initialName={t.name}
      kind={t.receipt_kind as ReceiptKind}
      initialFormat={t.format as ReceiptFormat}
      initialConfig={normalizeConfig(t.receipt_kind, t.config)}
      isDefault={t.is_default}
      version={t.version}
      archived={t.archived}
    />
  );
}
