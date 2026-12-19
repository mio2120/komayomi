// POST /api/studio/episodes/:id/submit … 話を審査に出す。送る内容: { agree: true }
// 同意の文面(SUBMIT_STATEMENT)と規約の版を consents に記録する。作品が下書き・差し戻しなら、作品も審査待ちにする
import { json, fail, readJson, idParam, dbFail, ownEpisode, auditStmt, agreedVersion, EDITABLE, TERMS_VERSION, SUBMIT_STATEMENT } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  if (body.agree !== true) return fail(400, "確認事項への同意が必要です", "not_agreed");
  try {
    const ep = await ownEpisode(env, data.author.id, id);
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    if (!EDITABLE.includes(ep.status)) return fail(409, "この話は審査中か、公開済みです", "not_editable");
    if (ep.work_status === "withdrawn") return fail(409, "取り下げた作品の話は出せません", "not_editable");
    if ((await agreedVersion(env, data.author.id)) !== TERMS_VERSION) {
      return fail(409, `利用規約が改定されました(${TERMS_VERSION}版)。作者ページのトップで新しい規約に同意してから出してください`, "terms_outdated");
    }
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM pages WHERE episode_id = ?").bind(id).first();
    if (!n.n) return fail(400, "画像を1枚以上追加してください", "no_pages");
    await env.DB.batch([
      env.DB.prepare("UPDATE episodes SET status = 'submitted', submitted_at = datetime('now') WHERE id = ?").bind(id),
      env.DB.prepare("UPDATE works SET status = 'submitted', submitted_at = datetime('now') WHERE id = ? AND status IN ('draft','rejected')").bind(ep.work_id),
      env.DB.prepare("INSERT INTO consents (author_id, work_id, terms_version, statement) VALUES (?, ?, ?, ?)")
        .bind(data.author.id, ep.work_id, TERMS_VERSION, SUBMIT_STATEMENT),
      auditStmt(env, data.user.email, "submit", `episode:${id}`, `pages=${n.n}`),
    ]);
    return json({ ok: true, status: "submitted" });
  } catch (e) {
    return dbFail(e);
  }
}
