// POST /api/studio/works/:id/comments … 作者が、自分の公開中の作品のコメント欄を閉じる・開く。送る内容: { closed: true | false }
// 閉じると、これまでのコメントも表示されなくなる(消えはしない)
import { json, fail, readJson, idParam, dbFail, ownWork, auditStmt } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id), body = await readJson(request);
  if (!body || typeof body.closed !== "boolean") return fail(400, "送られた内容が読めません", "bad_input");
  try {
    const w = id && await ownWork(env, data.author.id, id);
    if (!w) return fail(404, "作品が見つかりません", "not_found");
    if (w.status !== "published" || !w.slug) return fail(409, "公開中の作品だけ変更できます", "not_published");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO work_stats (slug, comments_closed) VALUES (?, ?) ON CONFLICT (slug) DO UPDATE SET comments_closed = excluded.comments_closed")
        .bind(w.slug, body.closed ? 1 : 0),
      auditStmt(env, data.user.email, body.closed ? "close_comments" : "open_comments", `work:${id}`),
    ]);
    return json({ ok: true, closed: body.closed });
  } catch (e) {
    return dbFail(e);
  }
}
