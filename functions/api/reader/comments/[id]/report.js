// POST /api/reader/comments/:id/report … ほかの人のコメントを通報する。送る内容: { reason }(理由は一覧から選ぶ)
// 通報した人が REPORT_LIMIT 人になったら、運営の確認待ちに戻して画面から隠す
import { json, fail, readJson, idParam, dbFail } from "../../../../_lib/common.js";
import { REPORT_LIMIT, REPORT_REASONS } from "../../../../_lib/reader.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id), me = data.session.reader.id;
  const body = await readJson(request);
  if (!body || !REPORT_REASONS.includes(body.reason)) return fail(400, "通報の理由を選んでください", "bad_input");
  if (!id) return fail(404, "コメントが見つかりません", "not_found");
  try {
    const c = await env.DB.prepare("SELECT reader_id FROM comments WHERE id = ? AND status = 'visible'").bind(id).first();
    if (!c) return fail(404, "コメントが見つかりません", "not_found");
    if (c.reader_id === me) return fail(400, "自分のコメントは通報できません", "own_comment");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO comment_reports (comment_id, reader_id, reason) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(id, me, body.reason),
      env.DB.prepare(`UPDATE comments SET status = 'pending' WHERE id = ? AND status = 'visible'
                      AND (SELECT COUNT(*) FROM comment_reports WHERE comment_id = ? AND resolved = 0) >= ?`).bind(id, id, REPORT_LIMIT),
    ]);
    return json({ ok: true });
  } catch (e) {
    return dbFail(e);
  }
}
