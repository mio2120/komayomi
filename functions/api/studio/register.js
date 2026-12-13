// POST /api/studio/register … 作者の初回登録(ペンネーム・公開してよいリンク・規約への同意)。
// 登録後も、ペンネームとリンクの変更に使える(同意の記録は初回だけ)
// 送る内容: { pen_name, links: { x, pixiv, site }, agree: true }
import { json, fail, readJson, textField, linksField, dbFail, auditStmt, LIMITS, TERMS_VERSION, REGISTER_STATEMENT } from "../../_lib/common.js";

export async function onRequestPost({ request, env, data }) {
  const a = data.author;
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const pen = textField(body.pen_name, { label: "ペンネーム", max: LIMITS.penName, required: true });
  if (pen.error) return fail(400, pen.error, "bad_input");
  const links = linksField(body.links);
  if (links.error) return fail(400, links.error, "bad_input");
  const first = a.status === "invited";
  if (first && body.agree !== true) return fail(400, "利用規約とプライバシーポリシーへの同意が必要です", "not_agreed");

  try {
    const stmts = [
      env.DB.prepare("UPDATE authors SET pen_name = ?, links = ?, status = 'active' WHERE id = ?").bind(pen.value, JSON.stringify(links.value), a.id),
      auditStmt(env, data.user.email, first ? "register" : "profile", `author:${a.id}`),
    ];
    if (first) {
      stmts.push(env.DB.prepare("INSERT INTO consents (author_id, work_id, terms_version, statement) VALUES (?, NULL, ?, ?)")
        .bind(a.id, TERMS_VERSION, REGISTER_STATEMENT));
    }
    await env.DB.batch(stmts);
  } catch (e) {
    return dbFail(e);
  }
  return json({ ok: true, author: { id: a.id, pen_name: pen.value, links: links.value, status: "active" } });
}
