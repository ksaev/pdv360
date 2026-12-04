import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadDocument } from "@/lib/storage";

export async function GET(_req: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const user = await getUser();
  if (!user) return new Response("Non autorisé", { status: 401 });
  const { id } = await ctx.params;
  const { rows } = await db.query(
    `SELECT id, filename, mime, storage, storage_key, data FROM documents WHERE id = $1 AND user_id = $2`,
    [id, user.id],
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
