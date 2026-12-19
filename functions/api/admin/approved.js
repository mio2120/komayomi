// GET /api/admin/approved … 承認済みで、まだ公開していない話の一覧(手元のツールの pull が使う)。
// 作品ごとにまとめ、作品の情報・作者のペンネームとリンク・最新の同意の記録・ページ(画像の id)を返す。
// 作者のメールアドレスは返さない(手元の公開台帳にも書き出しにも要らないため)
import { json, fail, dbFail, keyVersion } from "../../_lib/common.js";

export async function onRequestGet({ env }) {
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  try {
    const [eps, pages, consents, published] = await env.DB.batch([
      env.DB.prepare(`SELECT e.id, e.work_id, e.ep_no, e.title, e.reviewed_at,
                             w.slug, w.title AS work_title, w.genre, w.blurb, w.ai_used, w.ai_note, w.preview_pages, w.status AS work_status,
                             a.id AS author_id, a.pen_name, a.links
                      FROM episodes e JOIN works w ON w.id = e.work_id JOIN authors a ON a.id = w.author_id
                      WHERE e.status = 'approved' AND w.status <> 'withdrawn'
                      ORDER BY e.work_id, e.ep_no`),
      env.DB.prepare(`SELECT p.id, p.episode_id, p.page_no, p.r2_key, p.width, p.height, p.bytes
                      FROM pages p JOIN episodes e ON e.id = p.episode_id
                      WHERE e.status = 'approved' ORDER BY p.episode_id, p.page_no`),
      env.DB.prepare(`SELECT c.work_id, c.terms_version, c.statement, c.agreed_at
                      FROM consents c JOIN episodes e ON e.work_id = c.work_id
                      WHERE e.status = 'approved' GROUP BY c.id ORDER BY c.id DESC`),
      // すでに公開している話(同じ作品の続きを取り込むとき、手元にその話があるか確かめるため)
      env.DB.prepare(`SELECT e.work_id, e.ep_no FROM episodes e
                      WHERE e.status = 'published' AND e.work_id IN (SELECT work_id FROM episodes WHERE status = 'approved')`),
    ]);
    const works = new Map();
    for (const e of eps.results) {
      if (!works.has(e.work_id)) {
        const consent = consents.results.find(c => c.work_id === e.work_id) || null;
        works.set(e.work_id, {
          work_id: e.work_id, slug: e.slug, title: e.work_title, genre: e.genre, blurb: e.blurb,
          preview_pages: JSON.parse(e.preview_pages || "[1,2,3]"), status: e.work_status,
          ai: e.ai_used ? { used: true, note: e.ai_note || "" } : { used: false },
          author: { id: e.author_id, pen_name: e.pen_name, links: JSON.parse(e.links || "{}") },
          consent,
          published_episodes: published.results.filter(p => p.work_id === e.work_id).map(p => p.ep_no),
          episodes: [],
        });
      }
      works.get(e.work_id).episodes.push({
        id: e.id, ep_no: e.ep_no, title: e.title, reviewed_at: e.reviewed_at,
        pages: pages.results.filter(p => p.episode_id === e.id)
          .map(({ r2_key, episode_id, ...p }) => ({ ...p, type: r2_key.endsWith(".webp") ? "webp" : "jpg", v: keyVersion(r2_key) })),
      });
    }
    return json({ works: [...works.values()] });
  } catch (e) {
    return dbFail(e);
  }
}
