// GET   /api/studio/episodes/:id … 話の情報とページの一覧
// PATCH /api/studio/episodes/:id … 話のタイトルを直す(下書き・差し戻しのときだけ)。送る内容: { title }
import { json, fail, readJson, idParam, textField, dbFail, ownEpisode, keyVersion, EDITABLE, LIMITS } from "../../../_lib/common.js";

export async function onRequestGet({ env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  try {
    const ep = await ownEpisode(env, data.author.id, id);
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    const pages = await env.DB.prepare("SELECT id, page_no, r2_key, width, height, bytes FROM pages WHERE episode_id = ? ORDER BY page_no")
      .bind(id).all();
    return json({
      episode: { ...ep, editable: EDITABLE.includes(ep.status) },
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
