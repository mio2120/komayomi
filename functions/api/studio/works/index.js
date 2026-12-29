// GET  /api/studio/works … 自分の作品と、話ごとの状態・ページ数
// POST /api/studio/works … 作品を作る。送る内容: { title, genre, blurb, ai_used, ai_note }
import { json, fail, readJson, dbFail, auditStmt, workFields, LIMITS } from "../../../_lib/common.js";

export async function onRequestGet({ env, data }) {
  try {
    const [works, eps] = await env.DB.batch([
      env.DB.prepare(`SELECT id, title, genre, blurb, ai_used, ai_note, preview_pages, status, review_note, created_at, submitted_at, reviewed_at, published_at
                      FROM works WHERE author_id = ? ORDER BY id DESC`).bind(data.author.id),
      env.DB.prepare(`SELECT e.id, e.work_id, e.ep_no, e.title, e.status, e.review_note, e.submitted_at, e.reviewed_at,
                             (SELECT COUNT(*) FROM pages p WHERE p.episode_id = e.id) AS page_count
                      FROM episodes e JOIN works w ON w.id = e.work_id
                      WHERE w.author_id = ? ORDER BY e.work_id, e.ep_no`).bind(data.author.id),
    ]);
    // コメント欄を閉じた作品。コメントの表をまだ作っていないときは null(画面に設定を出さない)
    const closed = await env.DB.prepare(
      "SELECT w.id FROM works w JOIN work_stats s ON s.slug = w.slug WHERE w.author_id = ? AND s.comments_closed = 1",
    ).bind(data.author.id).all().then(x => new Set(x.results.map(y => y.id)), () => null);
    const list = works.results.map(w => ({
      ...w,
      comments_closed: closed && closed.has(w.id),
      ai_used: !!w.ai_used,
      preview_pages: JSON.parse(w.preview_pages || "[1,2,3]"),
      episodes: eps.results.filter(e => e.work_id === w.id),
    }));
    return json({ works: list });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestPost({ request, env, data }) {
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const f = workFields(body);
  if (f.error) return fail(400, f.error, "bad_input");
  try {
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM works WHERE author_id = ?").bind(data.author.id).first();
    if (n.n >= LIMITS.worksPerAuthor) return fail(409, `作品は${LIMITS.worksPerAuthor}件までです`, "too_many");
    const row = await env.DB.prepare("INSERT INTO works (author_id, title, genre, blurb, ai_used, ai_note) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(data.author.id, f.value.title, f.value.genre, f.value.blurb, f.value.ai_used ? 1 : 0, f.value.ai_note).first();
    await auditStmt(env, data.user.email, "create_work", `work:${row.id}`).run();
    return json({ ok: true, work: { id: row.id, ...f.value, status: "draft" } }, 201);
  } catch (e) {
    return dbFail(e);
  }
}
