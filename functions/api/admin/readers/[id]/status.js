// POST /api/admin/readers/:id/status … 読者を停止する・停止を解除する。
// 送る内容: { action: "suspend" | "resume", note: "停止の理由(任意・運営だけが見る)" }
// 停止した読者は、いいね・コメント・通報ができなくなり(functions/api/_middleware.js)、コメントはすべて表示されなくなる。解除すると元に戻る
import { json, fail, readJson, idParam, textField, dbFail, auditStmt, LIMITS } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id), body = await readJson(request);
  if (!body || !["suspend", "resume"].includes(body.action)) return fail(400, "操作の種類が正しくありません", "bad_input");
  const suspend = body.action === "suspend";
  const note = textField(suspend ? body.note : "", { label: "停止の理由", max: LIMITS.reviewNote, multiline: true });
  if (note.error) return fail(400, note.error, "bad_input");
  try {
    const r = id && await env.DB.prepare("SELECT id FROM readers WHERE id = ?").bind(id).first();
    if (!r) return fail(404, "読者が見つかりません(退会した可能性があります)", "not_found");
    const status = suspend ? "suspended" : "active";
    await env.DB.batch([
      env.DB.prepare("UPDATE readers SET status = ?, suspend_note = ? WHERE id = ?").bind(status, note.value, id),
      auditStmt(env, data.user.email, `reader_${body.action}`, `reader:${id}`),
    ]);
    return json({ ok: true, status });
  } catch (e) {
    return dbFail(e);
  }
}
