// POST /api/admin/episodes/:id/reject … 審査待ちの話を差し戻す。送る内容: { note: "理由(作者に見える)" }
// 差し戻すと、作者はその話を直してもう一度出せる。
// 作品がほかに審査待ち・承認済みの話を持たないなら、作品も差し戻し(作品の情報も直せるようになる)
import { json, fail, readJson, idParam, textField, dbFail, auditStmt, LIMITS } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const note = textField(body.note, { label: "差し戻しの理由", max: LIMITS.reviewNote, required: true, multiline: true });
  if (note.error) return fail(400, note.error, "bad_input");
  try {
    const ep = await env.DB.prepare("SELECT e.id, e.status, e.work_id FROM episodes e WHERE e.id = ?").bind(id).first();
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    if (ep.status !== "submitted") return fail(409, "審査待ちの話ではありません", "not_submitted", { status: ep.status });
    await env.DB.batch([
      env.DB.prepare("UPDATE episodes SET status = 'rejected', review_note = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'submitted' ").bind(note.value, id),
      env.DB.prepare(`UPDATE works SET status = 'rejected', review_note = ?, reviewed_at = datetime('now')
                      WHERE id = ? AND status = 'submitted'
                        AND NOT EXISTS (SELECT 1 FROM episodes WHERE work_id = ? AND id <> ? AND status IN ('submitted','approved','published'))`)
        .bind(note.value, ep.work_id, ep.work_id, id),
      auditStmt(env, data.user.email, "reject", `episode:${id}`, note.value),
    ]);
    return json({ ok: true, status: "rejected" });
  } catch (e) {
    return dbFail(e);
  }
}
