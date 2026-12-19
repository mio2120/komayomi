// POST /api/admin/episodes/:id/published … 承認済みの話を「公開中」にする(手元のツールが、サイトへの反映を確かめてから呼ぶ)。
// 送る内容: { slug }(作品の URL に使う名前。作品に初めて付けるときに記録する。以後は同じ名前でなければならない)
// すでに公開中なら何もしない(何度呼んでもよい)
import { json, fail, readJson, idParam, dbFail, auditStmt } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug)) return fail(400, "slug は半角英小文字・数字・ハイフン(40文字まで)", "bad_slug");
  try {
    const ep = await env.DB.prepare(
      "SELECT e.id, e.status, e.work_id, w.slug, w.status AS work_status FROM episodes e JOIN works w ON w.id = e.work_id WHERE e.id = ?",
    ).bind(id).first();
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    if (ep.slug && ep.slug !== slug) return fail(409, `この作品の slug は ${ep.slug} です`, "slug_mismatch", { slug: ep.slug });
    if (ep.status === "published") return json({ ok: true, status: "published", already: true });
    if (ep.status !== "approved") return fail(409, "承認済みの話ではありません", "not_approved", { status: ep.status });
    if (ep.work_status === "withdrawn") return fail(409, "取り下げた作品です", "withdrawn");
    if (!ep.slug) {
      const taken = await env.DB.prepare("SELECT id FROM works WHERE slug = ? AND id <> ?").bind(slug, ep.work_id).first();
      if (taken) return fail(409, "この slug は別の作品で使われています", "slug_taken");
    }
    await env.DB.batch([
      env.DB.prepare("UPDATE episodes SET status = 'published' WHERE id = ? AND status = 'approved'").bind(id),
      env.DB.prepare(`UPDATE works SET status = 'published', slug = COALESCE(slug, ?), published_at = COALESCE(published_at, datetime('now'))
                      WHERE id = ?`).bind(slug, ep.work_id),
      auditStmt(env, data.user.email, "publish", `episode:${id}`, slug),
    ]);
    return json({ ok: true, status: "published" });
  } catch (e) {
    return dbFail(e);
  }
}
