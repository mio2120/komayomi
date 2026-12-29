// DELETE /api/reader/comments/:id … 自分のコメントを消す
import { json, fail, idParam, dbFail } from "../../../../_lib/common.js";

export async function onRequestDelete({ env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "コメントが見つかりません", "not_found");
  try {
    const gone = await env.DB.prepare("DELETE FROM comments WHERE id = ? AND reader_id = ? RETURNING id").bind(id, data.session.reader.id).first();
    return gone ? json({ ok: true }) : fail(404, "コメントが見つかりません", "not_found");
  } catch (e) {
    return dbFail(e);
  }
}
