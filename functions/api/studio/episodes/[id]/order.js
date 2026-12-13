// POST /api/studio/episodes/:id/order … ページを並べ替える。送る内容: { pages: [ページのid, ...] }(新しい順番で、全ページ)
import { json, fail, readJson, idParam, dbFail, ownEpisode, EDITABLE } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  const body = await readJson(request);
  if (!body || !Array.isArray(body.pages)) return fail(400, "送られた内容が読めません", "bad_json");
  try {
    const ep = await ownEpisode(env, data.author.id, id);
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    if (!EDITABLE.includes(ep.status)) return fail(409, "審査中・公開後の話は直せません", "not_editable");
    const cur = (await env.DB.prepare("SELECT id FROM pages WHERE episode_id = ?").bind(id).all()).results.map(r => r.id);
    const want = body.pages;
    const same = want.length === cur.length && new Set(want).size === want.length && want.every(p => cur.includes(p));
    if (!same) return fail(400, "ページの一覧が最新ではありません。再読み込みしてください", "stale");
    // 番号が重ならないよう、いったん負の番号にしてから戻す
    await env.DB.batch([
      ...want.map((pid, i) => env.DB.prepare("UPDATE pages SET page_no = ? WHERE id = ?").bind(-(i + 1), pid)),
      env.DB.prepare("UPDATE pages SET page_no = -page_no WHERE episode_id = ? AND page_no < 0").bind(id),
    ]);
    return json({ ok: true });
  } catch (e) {
    return dbFail(e);
  }
}
