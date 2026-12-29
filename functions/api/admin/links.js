// GET /api/admin/links … 公開中の作品ごとの、作者の今のリンク(手元のツールの links が使う)。
// 作者が公開後にリンクを変えても、サイトには自動では出ない。運営がリンク先を確かめてから、ツールで反映する。
// 停止中の作者は含めない。メールアドレスは返さない
import { json, dbFail } from "../../_lib/common.js";

export async function onRequestGet({ env }) {
  try {
    const r = await env.DB.prepare(`SELECT w.id AS work_id, w.slug, w.title, a.pen_name, a.links
                                    FROM works w JOIN authors a ON a.id = w.author_id
                                    WHERE w.status = 'published' AND w.slug IS NOT NULL AND a.status = 'active' ORDER BY w.id`).all();
    return json({ works: r.results.map(w => ({ ...w, links: JSON.parse(w.links || "{}") })) });
  } catch (e) {
    return dbFail(e);
  }
}
