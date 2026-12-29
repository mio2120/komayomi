// GET /api/admin/queue … 運営の審査一覧。審査待ちの話と、作者・作品の件数を返す。
// 入口(functions/api/_middleware.js)で、運営としてログインしていることを確かめ済み。
// D1 の表は tools/d1/0001_init.sql で作る(未実行なら schema_missing を返す)
export async function onRequestGet({ data, env }) {
  if (!env.DB) return Response.json({ error: "データベースが結び付けられていません", reason: "db_not_bound" }, { status: 500 });
  try {
    const [authors, works, queue, approved] = await env.DB.batch([
      env.DB.prepare("SELECT status, COUNT(*) AS n FROM authors GROUP BY status"),
      env.DB.prepare("SELECT status, COUNT(*) AS n FROM works GROUP BY status"),
      // 審査待ちの話(古いものから)。ページ数も一緒に数える
      env.DB.prepare(`
        SELECT e.id AS episode_id, e.ep_no, e.title AS episode_title, e.submitted_at,
               w.id AS work_id, w.title AS work_title, w.genre,
               a.pen_name,
               (SELECT COUNT(*) FROM pages p WHERE p.episode_id = e.id) AS page_count
        FROM episodes e
        JOIN works w ON w.id = e.work_id
        JOIN authors a ON a.id = w.author_id
        WHERE e.status = 'submitted'
        ORDER BY e.submitted_at, e.id
        LIMIT 100`),
      // 承認済みで公開待ちの話(M4:手元のツールで pull → 公開する)
      env.DB.prepare(`
        SELECT e.id AS episode_id, e.ep_no, e.title AS episode_title, e.reviewed_at,
               w.id AS work_id, w.title AS work_title, w.slug, a.pen_name
        FROM episodes e JOIN works w ON w.id = e.work_id JOIN authors a ON a.id = w.author_id
        WHERE e.status = 'approved' AND w.status <> 'withdrawn'
        ORDER BY e.reviewed_at, e.id
        LIMIT 100`),
    ]);
    // 確認待ちのコメントの数。コメントの表をまだ作っていないときは null
    const comments = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE status = 'pending'").first().then(r => r.n, () => null);
    const toCounts = rows => Object.fromEntries(rows.results.map(r => [r.status, r.n]));
    return Response.json({
      me: data.user.email,
      counts: { authors: toCounts(authors), works: toCounts(works), comments },
      queue: queue.results,
      approved: approved.results,
      checkedAt: new Date().toISOString(),
    });
  } catch (e) {
    const missing = /no such table/i.test(String(e.message));
    return Response.json(
      { error: missing ? "データベースの表がまだ作られていません" : "データベースの読み取りに失敗しました", reason: missing ? "schema_missing" : "db_error" },
      { status: 500 },
    );
  }
}
