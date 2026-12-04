import "server-only";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Db } from "./db-types";
import { newId } from "./db-types";
import { sha256, type DocumentLoader } from "./ledger/receipts";

// Cloudflare R2 (API S3). Sans configuration R2, les fichiers sont conservés en base (BYTEA).
function r2() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) return null;
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });
  return { client, bucket: R2_BUCKET };
}

export const MAX_UPLOAD = 5 * 1024 * 1024;
export const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp", "application/pdf"];

export async function saveDocument(
  tx: Db,
  userId: string,
  doc: { transactionId: string | null; kind: "attachment" | "signature"; filename: string; mime: string; bytes: Buffer },
) {
  if (!ALLOWED_MIME.includes(doc.mime)) throw new Error("Type de fichier non autorisé");
  if (doc.bytes.length > MAX_UPLOAD) throw new Error("Fichier trop volumineux (5 Mo max)");
  const id = newId("doc");
  const hash = sha256(doc.bytes);
  const s3 = r2();
  let storage: "r2" | "db" = "db";
  let key: string | null = null;
  if (s3) {
    key = `${userId}/${doc.kind}/${id}`;
    await s3.client.send(
      new PutObjectCommand({
        Bucket: s3.bucket,
        Key: key,
        Body: doc.bytes,
        ContentType: doc.mime,
        Metadata: { sha256: hash },
      }),
    );
    storage = "r2";
  }
  await tx.query(
    `INSERT INTO documents (id, user_id, transaction_id, kind, filename, mime, size, sha256, storage, storage_key, data)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, userId, doc.transactionId, doc.kind, doc.filename.slice(0, 200), doc.mime, doc.bytes.length, hash, storage, key, storage === "db" ? doc.bytes : null],
  );
  return { id, sha256: hash };
}

export const loadDocument: DocumentLoader = async (doc) => {
  if (doc.storage === "db") {
    if (!doc.data) throw new Error("Document vide");
    return Buffer.from(doc.data);
  }
  const s3 = r2();
  if (!s3 || !doc.storage_key) throw new Error("Stockage R2 non configuré");
  const out = await s3.client.send(new GetObjectCommand({ Bucket: s3.bucket, Key: doc.storage_key }));
  const bytes = await out.Body!.transformToByteArray();
  return Buffer.from(bytes);
};

export function storageMode() {
  return r2() ? "Cloudflare R2" : "Base de données (R2 non configuré)";
}
