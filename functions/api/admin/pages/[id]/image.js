// GET /api/admin/pages/:id/image … 審査のために、投稿された画像を見る(R2 は非公開なので、この API から返す)
import { fail, idParam, dbFail } from "../../../../_lib/common.js";

export async function onRequestGet({ env, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "画像が見つかりません", "not_found");
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  if (!env.BUCKET) return fail(500, "画像の置き場が結び付けられていません", "bucket_not_bound");
  let row;
  try {
    row = await env.DB.prepare("SELECT r2_key FROM pages WHERE id = ?").bind(id).first();
  } catch (e) {
    return dbFail(e);
  }
  if (!row) return fail(404, "画像が見つかりません", "not_found");
  const obj = await env.BUCKET.get(row.r2_key);
  if (!obj) return fail(404, "画像が見つかりません", "not_found");
  return new Response(obj.body, {
    headers: {
      "Content-Type": (obj.httpMetadata && obj.httpMetadata.contentType) || "application/octet-stream",
      "Cache-Control": "private, max-age=3600", // URL の v は差し替えると変わる
      "X-Content-Type-Options": "nosniff",
    },
  });
}
