// POST /api/admin/episodes/:id/approve … 審査待ちの話を承認する。
// 送る内容: { checks: { all_ages: true, original: true, consent: true } }(確認項目をすべて確かめたこと)
// 作者が応援リンクを登録しているときは checks.support(リンク先を開いて確かめたこと)も必要
// 作品が審査待ち・差し戻しなら、作品も承認済みにする(公開中の作品の続きの話なら、作品は公開中のまま)
// 承認済みの話は、M4 で手元のツールが取り込んで公開する
import { json, fail, readJson, idParam, dbFail, auditStmt } from "../../../../_lib/common.js";

export const CHECKS = { all_ages: "全年齢向けの内容か", original: "自作、または権利を持つ作品か(無断転載でないか)", consent: "作者の同意の記録があるか" };

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const checks = body.checks || {};
  const missing = Object.keys(CHECKS).filter(k => checks[k] !== true);
  if (missing.length) return fail(400, "確認項目をすべて確かめてください", "checks_required", { missing });
  try {
    const ep = await env.DB.prepare("SELECT e.id, e.status, e.work_id, a.links FROM episodes e JOIN works w ON w.id = e.work_id JOIN authors a ON a.id = w.author_id WHERE e.id = ?").bind(id).first();
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    if (ep.status !== "submitted") return fail(409, "審査待ちの話ではありません", "not_submitted", { status: ep.status });
    const support = JSON.parse(ep.links || "{}").support;
    if (support && checks.support !== true) return fail(400, "応援リンクのリンク先を確かめてください", "checks_required", { missing: ["support"] });
    // 運営は1人の想定。念のため、話の更新は審査待ちのときだけ効くようにしている
    await env.DB.batch([
      env.DB.prepare("UPDATE episodes SET status = 'approved', review_note = '', reviewed_at = datetime('now') WHERE id = ? AND status = 'submitted' ").bind(id),
      env.DB.prepare(`UPDATE works SET status = 'approved', review_note = '', reviewed_at = datetime('now')
                      WHERE id = ? AND status IN ('submitted','rejected','draft')`).bind(ep.work_id),
      auditStmt(env, data.user.email, "approve", `episode:${id}`, Object.keys(CHECKS).join(",") + (support ? `,support ${support}` : "")),
    ]);
    return json({ ok: true, status: "approved" });
  } catch (e) {
    return dbFail(e);
  }
}
