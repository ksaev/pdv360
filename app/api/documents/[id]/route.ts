import { getContext } from "@/lib/tenancy/context";
import { db } from "@/lib/db";
import { loadDocument } from "@/lib/storage";

export async function GET(_req: Request, route: RouteContext<"/api/documents/[id]">) {
  const ctx = await getContext();
  if (!ctx) return new Response("Non autorisé", { status: 401 });
  const { id } = await route.params;
  const { rows } = await db.query(
    `SELECT id, filename, mime, storage, storage_key, data FROM documents WHERE id = $1 AND org_id = $2`,
    [id, ctx.orgId],
  );
  const doc = rows[0];
  if (!doc) return new Response("Introuvable", { status: 404 });
  const bytes = await loadDocument(doc as never);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Disposition": `inline; filename="${encodeURIComponent(doc.filename)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
