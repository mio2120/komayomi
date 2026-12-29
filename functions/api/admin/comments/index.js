// GET /api/admin/comments … 運営のコメント確認。確認待ち・通報あり・最近のもの(表示中と非表示)・停止中の読者を返す
import { json, dbFail } from "../../../_lib/common.js";
import { commentsAutoShow } from "../../../_lib/reader.js";

const COLS = `c.id, c.slug, c.ep_no, c.body, c.status, c.created_at, r.id AS reader_id, r.name, r.status AS reader_status,
  (SELECT COUNT(*) FROM comment_reports p WHERE p.comment_id = c.id AND p.resolved = 0) AS reports,
  (SELECT GROUP_CONCAT(DISTINCT p.reason) FROM comment_reports p WHERE p.comment_id = c.id AND p.resolved = 0) AS reasons`;

export async function onRequestGet({ env }) {
  try {
    const [pending, reported, recent, suspended] = await env.DB.batch([
      env.DB.prepare(`SELECT ${COLS} FROM comments c JOIN readers r ON r.id = c.reader_id WHERE c.status = 'pending' ORDER BY c.id LIMIT 100`),
      env.DB.prepare(`SELECT ${COLS} FROM comments c JOIN readers r ON r.id = c.reader_id
                      WHERE c.status = 'visible' AND c.id IN (SELECT comment_id FROM comment_reports WHERE resolved = 0) ORDER BY c.id LIMIT 100`),
      env.DB.prepare(`SELECT ${COLS} FROM comments c JOIN readers r ON r.id = c.reader_id WHERE c.status <> 'pending' ORDER BY c.id DESC LIMIT 50`),
      env.DB.prepare("SELECT id AS reader_id, name, suspend_note FROM readers WHERE status = 'suspended' ORDER BY id DESC LIMIT 100"),
    ]);
    return json({ autoShow: commentsAutoShow(env), pending: pending.results, reported: reported.results, recent: recent.results, suspended: suspended.results });
  } catch (e) {
    return dbFail(e);
  }
}
