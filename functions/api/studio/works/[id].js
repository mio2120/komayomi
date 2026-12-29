// PATCH /api/studio/works/:id … 作品の情報を直す(下書き・差し戻しのときだけ)。
// 送る内容: { title, genre, blurb, ai_used, ai_note, preview_pages: [1,2,3] }(試し読みに使うページ。最大3つ)
// DELETE /api/studio/works/:id … 作品を、話と画像ごと消す(一度も審査に出していない下書きだけ)。
// 審査に出したことがある作品は、同意の記録(consents)を残す決まりなので消せない
import { json, fail, readJson, idParam, dbFail, ownWork, auditStmt, workFields, deleteImages, EDITABLE, LIMITS } from "../../../_lib/common.js";

export async function onRequestPatch({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "作品が見つかりません", "not_found");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const f = workFields(body);
  if (f.error) return fail(400, f.error, "bad_input");
  let preview = body.preview_pages ?? [1, 2, 3];
  if (!Array.isArray(preview) || preview.length < 1 || preview.length > 3
      || !preview.every(n => Number.isInteger(n) && n >= 1 && n <= LIMITS.pagesPerEpisode)) {
    return fail(400, "試し読みのページは1〜3つ、ページ番号で選んでください", "bad_input");
  }
  preview = [...new Set(preview)].sort((a, b) => a - b);
  try {
    const w = await ownWork(env, data.author.id, id);
    if (!w) return fail(404, "作品が見つかりません", "not_found");
    if (!EDITABLE.includes(w.status)) return fail(409, "審査中・公開後の作品は直せません", "not_editable");
    await env.DB.batch([
      env.DB.prepare("UPDATE works SET title = ?, genre = ?, blurb = ?, ai_used = ?, ai_note = ?, preview_pages = ? WHERE id = ?")
        .bind(f.value.title, f.value.genre, f.value.blurb, f.value.ai_used ? 1 : 0, f.value.ai_note, JSON.stringify(preview), id),
      auditStmt(env, data.user.email, "edit_work", `work:${id}`),
    ]);
    return json({ ok: true, work: { id, ...f.value, preview_pages: preview, status: w.status } });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestDelete({ env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "作品が見つかりません", "not_found");
  if (!env.BUCKET) return fail(500, "画像の置き場が結び付けられていません", "bucket_not_bound");
  try {
    const w = await ownWork(env, data.author.id, id);
    if (!w) return fail(404, "作品が見つかりません", "not_found");
    const pages = await env.DB.prepare("SELECT p.r2_key FROM pages p JOIN episodes e ON e.id = p.episode_id WHERE e.work_id = ?").bind(id).all();
    // 話とページの記録は一緒に消える
    const gone = await env.DB.prepare(
      `DELETE FROM works WHERE id = ? AND status = 'draft'
         AND NOT EXISTS (SELECT 1 FROM consents WHERE work_id = ?)
         AND NOT EXISTS (SELECT 1 FROM episodes WHERE work_id = ? AND status <> 'draft') RETURNING id`,
    ).bind(id, id, id).first();
    if (!gone) return fail(409, "審査に出したことがある作品は削除できません。掲載をやめるときは、取り下げをご依頼ください", "already_submitted");
    await auditStmt(env, data.user.email, "delete_work", `work:${id}`, w.title).run();
    await deleteImages(env, pages.results.map(p => p.r2_key));
    return json({ ok: true });
  } catch (e) {
    return dbFail(e);
  }
}
