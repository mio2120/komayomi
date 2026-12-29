// GET   /api/studio/episodes/:id … 話の情報とページの一覧
// PATCH /api/studio/episodes/:id … 話のタイトルを直す(下書き・差し戻しのときだけ)。送る内容: { title }
// DELETE /api/studio/episodes/:id … 話を画像ごと消す(下書き・差し戻しで、その作品の最後の話だけ。話の番号が飛ばないようにするため)
import { json, fail, readJson, idParam, textField, dbFail, ownEpisode, auditStmt, deleteImages, keyVersion, EDITABLE, LIMITS } from "../../../_lib/common.js";

export async function onRequestGet({ env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  try {
    const ep = await ownEpisode(env, data.author.id, id);
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    const pages = await env.DB.prepare("SELECT id, page_no, r2_key, width, height, bytes FROM pages WHERE episode_id = ? ORDER BY page_no")
      .bind(id).all();
    const last = await env.DB.prepare("SELECT MAX(ep_no) AS n FROM episodes WHERE work_id = ?").bind(ep.work_id).first();
    return json({
      episode: { ...ep, editable: EDITABLE.includes(ep.status), is_last: ep.ep_no === last.n },
      // 画像は /api/studio/pages/:id/image?v=… で見る(v は差し替えたら変わる)
      pages: pages.results.map(({ r2_key, ...p }) => ({ ...p, v: keyVersion(r2_key) })),
    });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestPatch({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const title = textField(body.title, { label: "話のタイトル", max: LIMITS.title, required: true });
  if (title.error) return fail(400, title.error, "bad_input");
  try {
    const ep = await ownEpisode(env, data.author.id, id);
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    if (!EDITABLE.includes(ep.status)) return fail(409, "審査中・公開後の話は直せません", "not_editable");
    await env.DB.prepare("UPDATE episodes SET title = ? WHERE id = ?").bind(title.value, id).run();
    return json({ ok: true });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestDelete({ env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  if (!env.BUCKET) return fail(500, "画像の置き場が結び付けられていません", "bucket_not_bound");
  try {
    const ep = await ownEpisode(env, data.author.id, id);
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    if (!EDITABLE.includes(ep.status)) return fail(409, "審査中・公開後の話は削除できません", "not_editable");
    const pages = await env.DB.prepare("SELECT r2_key FROM pages WHERE episode_id = ?").bind(id).all();
    // 確かめた後に審査に出された場合などに消さないよう、条件を付けて消す(ページの記録は一緒に消える)
    const gone = await env.DB.prepare(
      `DELETE FROM episodes WHERE id = ? AND status IN ('draft','rejected')
         AND ep_no = (SELECT MAX(ep_no) FROM episodes WHERE work_id = ?) RETURNING id`,
    ).bind(id, ep.work_id).first();
    if (!gone) return fail(409, "削除できるのは、最後の話だけです。後ろの話から順に削除してください", "not_last");
    await auditStmt(env, data.user.email, "delete_episode", `episode:${id}`, `work=${ep.work_id} ep_no=${ep.ep_no} ${ep.title}`).run();
    await deleteImages(env, pages.results.map(p => p.r2_key));
    return json({ ok: true });
  } catch (e) {
    return dbFail(e);
  }
}
