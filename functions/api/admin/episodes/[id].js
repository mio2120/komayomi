// GET /api/admin/episodes/:id … 審査に使う、話の詳しい情報。
// 作品・作者(未成年かどうか、公開してよいリンク)・ページの一覧・同意の記録・これまでの操作の記録を返す
import { json, fail, idParam, dbFail, keyVersion } from "../../../_lib/common.js";

export async function onRequestGet({ env, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "話が見つかりません", "not_found");
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  try {
    const ep = await env.DB.prepare(
      `SELECT e.id, e.work_id, e.ep_no, e.title, e.status, e.review_note, e.submitted_at, e.reviewed_at,
              w.title AS work_title, w.genre, w.blurb, w.ai_used, w.ai_note, w.preview_pages, w.status AS work_status, w.review_note AS work_review_note,
              a.id AS author_id, a.pen_name, a.is_minor, a.links, a.status AS author_status, a.note AS author_note
       FROM episodes e JOIN works w ON w.id = e.work_id JOIN authors a ON a.id = w.author_id
       WHERE e.id = ?`,
    ).bind(id).first();
    if (!ep) return fail(404, "話が見つかりません", "not_found");
    const [pages, consents, history] = await env.DB.batch([
      env.DB.prepare("SELECT id, page_no, r2_key, width, height, bytes FROM pages WHERE episode_id = ? ORDER BY page_no").bind(id),
      env.DB.prepare(`SELECT terms_version, statement, agreed_at, work_id FROM consents
                      WHERE author_id = ? AND (work_id = ? OR work_id IS NULL) ORDER BY id DESC LIMIT 20`).bind(ep.author_id, ep.work_id),
      // 消した話・作品の番号は次に作ったものに再び使われることがあるので、消した記録より後だけを出す
      env.DB.prepare(`SELECT actor, action, detail, at FROM audit_log l
                      WHERE target IN (?, ?)
                        AND id > COALESCE((SELECT MAX(d.id) FROM audit_log d
                                           WHERE d.target = l.target AND d.action IN ('delete_episode','delete_work')), 0)
                      ORDER BY id DESC LIMIT 50`).bind(`episode:${id}`, `work:${ep.work_id}`),
    ]);
    return json({
      episode: { ...ep, ai_used: !!ep.ai_used, links: JSON.parse(ep.links || "{}"), preview_pages: JSON.parse(ep.preview_pages || "[1,2,3]") },
      pages: pages.results.map(({ r2_key, ...p }) => ({ ...p, v: keyVersion(r2_key) })),
      consents: consents.results,
      history: history.results,
    });
  } catch (e) {
    return dbFail(e);
  }
}
