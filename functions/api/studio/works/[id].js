// PATCH /api/studio/works/:id … 作品の情報を直す(下書き・差し戻しのときだけ)。
// 送る内容: { title, genre, blurb, ai_used, ai_note, preview_pages: [1,2,3] }(試し読みに使うページ。最大3つ)
import { json, fail, readJson, idParam, dbFail, ownWork, auditStmt, workFields, EDITABLE, LIMITS } from "../../../_lib/common.js";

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
