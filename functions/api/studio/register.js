// POST /api/studio/register … 作者の初回登録(ペンネーム・公開してよいリンク・規約への同意)。
// 登録後も、ペンネームとリンクの変更に使える。
// 同意の記録は、初回と、規約の改定後に agree: true で送られたとき(最後に同意した版が今の版と違うとき)だけ足す
// 送る内容: { pen_name, links: { x, pixiv, site, support }, agree: true, support_ok: true }
// support_ok … 応援リンクを新しく登録・変更するときの確認(SUPPORT_STATEMENT)。確認したことと URL を操作の記録に残す
import { json, fail, readJson, textField, linksField, dbFail, auditStmt, agreedVersion, LIMITS, TERMS_VERSION, REGISTER_STATEMENT } from "../../_lib/common.js";

export async function onRequestPost({ request, env, data }) {
  const a = data.author;
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const pen = textField(body.pen_name, { label: "ペンネーム", max: LIMITS.penName, required: true });
  if (pen.error) return fail(400, pen.error, "bad_input");
  const links = linksField(body.links);
  if (links.error) return fail(400, links.error, "bad_input");
  let before = {};
  try { before = JSON.parse(a.links || "{}"); } catch { /* 読めなければ、なかったことにする */ }
  const newSupport = links.value.support && links.value.support !== before.support;
  if (newSupport && body.support_ok !== true) return fail(400, "応援リンクの確認事項にチェックを入れてください", "support_not_confirmed");
  const first = a.status === "invited";
  if (first && body.agree !== true) return fail(400, "利用規約とプライバシーポリシーへの同意が必要です", "not_agreed");

  let reagree = false;
  try {
    reagree = !first && body.agree === true && (await agreedVersion(env, a.id)) !== TERMS_VERSION;
    const stmts = [
      env.DB.prepare("UPDATE authors SET pen_name = ?, links = ?, status = 'active' WHERE id = ?").bind(pen.value, JSON.stringify(links.value), a.id),
      auditStmt(env, data.user.email, first ? "register" : "profile", `author:${a.id}`),
    ];
    if (newSupport) stmts.push(auditStmt(env, data.user.email, "support_link", `author:${a.id}`, links.value.support));
    if (reagree) stmts.push(auditStmt(env, data.user.email, "agree_terms", `author:${a.id}`, TERMS_VERSION));
    if (first || reagree) {
      stmts.push(env.DB.prepare("INSERT INTO consents (author_id, work_id, terms_version, statement) VALUES (?, NULL, ?, ?)")
        .bind(a.id, TERMS_VERSION, REGISTER_STATEMENT));
    }
    await env.DB.batch(stmts);
  } catch (e) {
    return dbFail(e);
  }
  return json({ ok: true, author: { id: a.id, pen_name: pen.value, links: links.value, status: "active", terms_version: (first || reagree) ? TERMS_VERSION : await agreedVersion(env, a.id).catch(() => null) } });
}
