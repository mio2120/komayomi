// GET /api/reader/works/:slug … 作品のいいね数と、自分がいいねしたか。リーダーで作品を開いたときに1回だけ呼ばれる
import { json, fail, dbFail } from "../../../../_lib/common.js";
import { readerReady, slugParam } from "../../../../_lib/reader.js";

export async function onRequestGet({ env, data, params }) {
  const slug = slugParam(params.slug);
  if (!slug) return fail(404, "作品が見つかりません", "not_found");
  if (!readerReady(env)) return json({ ready: false });
  const reader = data.session && data.session.reader;
  try {
    const r = await env.DB.prepare(
      `SELECT COALESCE((SELECT likes FROM work_stats WHERE slug = ?), 0) AS likes,
              EXISTS (SELECT 1 FROM likes WHERE reader_id = ? AND slug = ?) AS liked`,
    ).bind(slug, reader ? reader.id : 0, slug).first();
    return json({ ready: true, signed_in: !!reader, likes: r.likes, liked: !!r.liked });
  } catch (e) {
    return dbFail(e);
  }
}
