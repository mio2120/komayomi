// PUT    /api/reader/works/:slug/like … いいねする
// DELETE /api/reader/works/:slug/like … いいねを取り消す
// どちらも、何度送っても結果は同じ(二重に数えない)。数の更新と記録は、1つのまとまり(トランザクション)で行う
import { json, fail, dbFail } from "../../../../_lib/common.js";
import { isPublished, slugParam } from "../../../../_lib/reader.js";

const countStmt = (env, slug) => env.DB.prepare("SELECT COALESCE((SELECT likes FROM work_stats WHERE slug = ?), 0) AS likes").bind(slug);

export async function onRequestPut({ request, env, data, params }) {
  const slug = slugParam(params.slug), id = data.session.reader.id;
  try {
    if (!slug || !(await isPublished(env, new URL(request.url).origin, slug))) return fail(404, "作品が見つかりません", "not_found");
    const r = await env.DB.batch([
      // まだいいねしていないときだけ、数を1つ増やす
      env.DB.prepare(`INSERT INTO work_stats (slug, likes)
                      SELECT ?, 1 WHERE NOT EXISTS (SELECT 1 FROM likes WHERE reader_id = ? AND slug = ?)
                      ON CONFLICT (slug) DO UPDATE SET likes = likes + 1`).bind(slug, id, slug),
      env.DB.prepare("INSERT INTO likes (reader_id, slug) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(id, slug),
      countStmt(env, slug),
    ]);
    return json({ liked: true, likes: r[2].results[0].likes });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestDelete({ env, data, params }) {
  const slug = slugParam(params.slug), id = data.session.reader.id;
  if (!slug) return fail(404, "作品が見つかりません", "not_found");
  try {
    const r = await env.DB.batch([
      env.DB.prepare(`UPDATE work_stats SET likes = MAX(likes - 1, 0)
                      WHERE slug = ? AND EXISTS (SELECT 1 FROM likes WHERE reader_id = ? AND slug = ?)`).bind(slug, id, slug),
      env.DB.prepare("DELETE FROM likes WHERE reader_id = ? AND slug = ?").bind(id, slug),
      countStmt(env, slug),
    ]);
    return json({ liked: false, likes: r[2].results[0].likes });
  } catch (e) {
    return dbFail(e);
  }
}
