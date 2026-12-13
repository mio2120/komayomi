// PUT    /api/studio/episodes/:id/pages/:no … 画像を1枚保存する(新しいページは最後の次の番号だけ。既にある番号なら差し替え)
// DELETE /api/studio/episodes/:id/pages/:no … 1枚消す(後ろのページは1つずつ前に詰める)
//
// 画像は作者のブラウザで幅1080px以内の WebP(使えなければ JPEG)に変換してから、本文にそのまま入れて送る。
// ヘッダー X-Image-Width / X-Image-Height に画像の大きさを入れる(記録用)。
// R2 のキーは ep/<話のid>/<ランダム>.<拡張子>。ページの並べ替えでは D1 の page_no だけを変え、R2 は動かさない
import { json, fail, idParam, dbFail, ownEpisode, sniffImage, keyVersion, EDITABLE, LIMITS } from "../../../../../_lib/common.js";

async function target(env, data, params) {
  const id = idParam(params.id), no = idParam(params.no);
  if (!id) return { res: fail(404, "話が見つかりません", "not_found") };
  if (!no || no > LIMITS.pagesPerEpisode) return { res: fail(400, `ページは1〜${LIMITS.pagesPerEpisode}までです`, "bad_page_no") };
  if (!env.BUCKET) return { res: fail(500, "画像の置き場が結び付けられていません", "bucket_not_bound") };
  const ep = await ownEpisode(env, data.author.id, id);
  if (!ep) return { res: fail(404, "話が見つかりません", "not_found") };
  if (!EDITABLE.includes(ep.status)) return { res: fail(409, "審査中・公開後の話は直せません", "not_editable") };
  return { id, no };
}

const dim = v => (/^\d{1,5}$/.test(v || "") ? Number(v) : null);

export async function onRequestPut({ request, env, data, params }) {
  let t;
  try { t = await target(env, data, params); } catch (e) { return dbFail(e); }
  if (t.res) return t.res;
  const { id, no } = t;

  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > LIMITS.imageBytes) return fail(413, "画像は1枚1MBまでです", "too_large");
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length) return fail(400, "画像が空です", "empty");
  if (buf.length > LIMITS.imageBytes) return fail(413, "画像は1枚1MBまでです", "too_large");
  const type = sniffImage(buf);
  if (!type) return fail(415, "WebP か JPEG の画像を送ってください", "bad_type");

  try {
    const [cnt, existing] = await env.DB.batch([
      env.DB.prepare("SELECT COUNT(*) AS n FROM pages WHERE episode_id = ?").bind(id),
      env.DB.prepare("SELECT id, r2_key FROM pages WHERE episode_id = ? AND page_no = ?").bind(id, no),
    ]);
    const n = cnt.results[0].n, old = existing.results[0];
    if (!old && no !== n + 1) return fail(400, `次に追加できるのは${n + 1}ページ目です`, "bad_page_no", { next: n + 1 });

    const key = `ep/${id}/${crypto.randomUUID()}.${type === "image/webp" ? "webp" : "jpg"}`;
    await env.BUCKET.put(key, buf, { httpMetadata: { contentType: type } });
    const w = dim(request.headers.get("X-Image-Width")), h = dim(request.headers.get("X-Image-Height"));
    let pageId;
    try {
      if (old) {
        await env.DB.prepare("UPDATE pages SET r2_key = ?, width = ?, height = ?, bytes = ? WHERE id = ?").bind(key, w, h, buf.length, old.id).run();
        pageId = old.id;
      } else {
        const row = await env.DB.prepare("INSERT INTO pages (episode_id, page_no, r2_key, width, height, bytes) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
          .bind(id, no, key, w, h, buf.length).first();
        pageId = row.id;
      }
    } catch (e) {
      await env.BUCKET.delete(key); // 記録できなかった画像は残さない
      return dbFail(e);
    }
    if (old) await env.BUCKET.delete(old.r2_key);
    return json({ ok: true, page: { id: pageId, page_no: no, width: w, height: h, bytes: buf.length, v: keyVersion(key) } }, old ? 200 : 201);
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestDelete({ env, data, params }) {
  try {
    const t = await target(env, data, params);
    if (t.res) return t.res;
    const { id, no } = t;
    const old = await env.DB.prepare("SELECT id, r2_key FROM pages WHERE episode_id = ? AND page_no = ?").bind(id, no).first();
    if (!old) return fail(404, "そのページはありません", "not_found");
    // 後ろのページを詰める。番号が重ならないよう、いったん負の番号にしてから戻す
    await env.DB.batch([
      env.DB.prepare("DELETE FROM pages WHERE id = ?").bind(old.id),
      env.DB.prepare("UPDATE pages SET page_no = -(page_no - 1) WHERE episode_id = ? AND page_no > ?").bind(id, no),
      env.DB.prepare("UPDATE pages SET page_no = -page_no WHERE episode_id = ? AND page_no < 0").bind(id),
    ]);
    await env.BUCKET.delete(old.r2_key);
    return json({ ok: true });
  } catch (e) {
    return dbFail(e);
  }
}
