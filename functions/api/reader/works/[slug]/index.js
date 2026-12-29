// GET /api/reader/works/:slug … 作品のいいね数と、自分がいいねしたか、コメント欄が使えるか。リーダーで作品を開いたときに1回だけ呼ばれる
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
    // コメントの表をまだ作っていないときは null にして、いいねだけを使えるようにする
    const comments = await env.DB.prepare(
      "SELECT (SELECT comments_closed FROM work_stats WHERE slug = ?) AS closed, (SELECT MAX(id) FROM comments) AS n",
    ).bind(slug).first().then(c => (c.closed ? "closed" : "open"), () => null);
    return json({ ready: true, signed_in: !!reader, likes: r.likes, liked: !!r.liked, comments });
  } catch (e) {
    return dbFail(e);
  }
}
