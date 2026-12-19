// POST /api/admin/works/:id/withdrawn … 作品を取り下げにする(作者からの取り下げ依頼・削除依頼、または掲載しないと決めたとき)。
// 送る内容: { note: "理由(任意・作者に見える)" }
// 作品と、取り下げ以外のすべての話を withdrawn にする。以後、作者はこの作品を直せず、話も追加できない。
// サイトからの削除は、手元のツールで unpublish → export → push を行う(運営の画面から取り下げたときも同じ)
import { json, fail, readJson, idParam, textField, dbFail, auditStmt, LIMITS } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "作品が見つかりません", "not_found");
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const note = textField(body.note, { label: "取り下げの理由", max: LIMITS.reviewNote, multiline: true });
  if (note.error) return fail(400, note.error, "bad_input");
  try {
    const w = await env.DB.prepare("SELECT id, status, slug FROM works WHERE id = ?").bind(id).first();
    if (!w) return fail(404, "作品が見つかりません", "not_found");
    if (w.status === "withdrawn") return json({ ok: true, status: "withdrawn", already: true, slug: w.slug });
    await env.DB.batch([
      env.DB.prepare("UPDATE works SET status = 'withdrawn', review_note = ? WHERE id = ?").bind(note.value, id),
      env.DB.prepare("UPDATE episodes SET status = 'withdrawn' WHERE work_id = ? AND status <> 'withdrawn'").bind(id),
      auditStmt(env, data.user.email, "withdraw", `work:${id}`, note.value),
    ]);
    // slug があれば、サイトに出ていた(または出す予定だった)作品。手元のツールでの削除が必要
    return json({ ok: true, status: "withdrawn", slug: w.slug, was: w.status });
  } catch (e) {
    return dbFail(e);
  }
}
