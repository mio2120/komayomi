// GET /api/studio/pages/:id/image … 自分の話の画像を見る(編集画面の一覧・プレビュー用)。
// R2 は非公開なので、持ち主の作者だけにこの API から返す。
// URL に v(差し替えたら変わる値)が付くので、本人のブラウザには1時間覚えさせてよい(private)
import { fail, idParam, dbFail } from "../../../../_lib/common.js";

export async function onRequestGet({ env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "画像が見つかりません", "not_found");
  if (!env.BUCKET) return fail(500, "画像の置き場が結び付けられていません", "bucket_not_bound");
  let row;
  try {
    row = await env.DB.prepare(
      `SELECT p.r2_key FROM pages p JOIN episodes e ON e.id = p.episode_id JOIN works w ON w.id = e.work_id
       WHERE p.id = ? AND w.author_id = ?`,
    ).bind(id, data.author.id).first();
  } catch (e) {
    return dbFail(e);
  }
  if (!row) return fail(404, "画像が見つかりません", "not_found");
  const obj = await env.BUCKET.get(row.r2_key);
  if (!obj) return fail(404, "画像が見つかりません", "not_found");
  return new Response(obj.body, {
    headers: {
      "Content-Type": (obj.httpMetadata && obj.httpMetadata.contentType) || "application/octet-stream",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
