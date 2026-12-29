// POST /api/admin/authors/:id/status … 作者を停止する・停止を解除する。
// 送る内容: { action: "suspend" | "resume", note: "停止の理由(任意・運営だけが見る)" }
// 停止した作者は、作者の API をすべて使えなくなる(functions/api/_middleware.js の loadAuthor が 403 を返す)。
// 公開中・審査待ちの作品はそのまま残る。サイトから消すときは、作品の取り下げを別に行う。
// 解除したときの状態は、規約に同意済み(登録済み)なら active、まだなら invited に戻す
import { json, fail, readJson, idParam, textField, dbFail, auditStmt, agreedVersion, LIMITS } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "作者が見つかりません", "not_found");
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  if (!["suspend", "resume"].includes(body.action)) return fail(400, "操作の種類が正しくありません", "bad_input");
  const suspend = body.action === "suspend";
  const note = textField(suspend ? body.note : "", { label: "停止の理由", max: LIMITS.reviewNote, multiline: true });
  if (note.error) return fail(400, note.error, "bad_input");
  try {
    const a = await env.DB.prepare("SELECT id, status FROM authors WHERE id = ?").bind(id).first();
    if (!a) return fail(404, "作者が見つかりません", "not_found");
    // すでにその状態なら何もしない(二重に押したときなど)
    if ((a.status === "suspended") === suspend) return json({ ok: true, status: a.status, already: true });
    const next = suspend ? "suspended" : (await agreedVersion(env, id)) ? "active" : "invited";
    await env.DB.batch([
      env.DB.prepare("UPDATE authors SET status = ? WHERE id = ?").bind(next, id),
      auditStmt(env, data.user.email, body.action, `author:${id}`, note.value),
    ]);
    return json({ ok: true, status: next });
  } catch (e) {
    return dbFail(e);
  }
}
