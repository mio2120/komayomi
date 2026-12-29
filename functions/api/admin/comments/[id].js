// POST /api/admin/comments/:id … コメントを確認した結果。送る内容: { action: "show" | "hide" | "delete" }
//   show … 表示する。それまでの通報は確認済みにする
//   hide … 非表示にする(書いた本人には「運営が非表示にしました」と出る)
//   delete … 消す(元に戻せない)
// 操作の記録には、コメントの内容は残さない(本人が退会したときに消えるはずの情報なので)
import { json, fail, readJson, idParam, dbFail, auditStmt } from "../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id), body = await readJson(request);
  if (!body || !["show", "hide", "delete"].includes(body.action)) return fail(400, "操作の種類が正しくありません", "bad_input");
  try {
    const c = id && await env.DB.prepare("SELECT id, slug, ep_no FROM comments WHERE id = ?").bind(id).first();
    if (!c) return fail(404, "コメントが見つかりません(本人が消した可能性があります)", "not_found");
    const change = body.action === "delete"
      ? [env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(id)]
      : [env.DB.prepare("UPDATE comments SET status = ? WHERE id = ?").bind(body.action === "show" ? "visible" : "hidden", id),
        env.DB.prepare("UPDATE comment_reports SET resolved = 1 WHERE comment_id = ?").bind(id)];
    await env.DB.batch([...change, auditStmt(env, data.user.email, `comment_${body.action}`, `comment:${id}`, `${c.slug} ep${c.ep_no}`)]);
    return json({ ok: true });
  } catch (e) {
    return dbFail(e);
  }
}
