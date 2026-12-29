// GET  /api/reader/works/:slug/episodes/:no/comments?before=番号 … 話のコメント(新しい順に20件ずつ)
//   ほかの人のコメントは「表示中」だけ。自分のコメントは、確認待ち・非表示のものも状態つきで返す
// POST /api/reader/works/:slug/episodes/:no/comments … コメントを書く。送る内容: { body }
import { json, fail, readJson, idParam, dbFail, TERMS_VERSION } from "../../../../../../_lib/common.js";
import { commentBody, commentsAutoShow, isPublished, readerReady, slugParam, COMMENT_MAX, COMMENT_PAGE, COMMENT_PER_DAY, COMMENT_WAIT, REPORT_REASONS } from "../../../../../../_lib/reader.js";

const isClosed = (env, slug) => env.DB.prepare("SELECT comments_closed AS c FROM work_stats WHERE slug = ?").bind(slug).first().then(r => !!(r && r.c));

export async function onRequestGet({ request, env, data, params }) {
  const slug = slugParam(params.slug), no = idParam(params.no);
  if (!slug || !no || !readerReady(env)) return fail(404, "話が見つかりません", "not_found");
  const before = idParam(new URL(request.url).searchParams.get("before")) || 999999999;
  const reader = data.session && data.session.reader, me = reader ? reader.id : 0;
  try {
    if (await isClosed(env, slug)) return json({ closed: true, comments: [], next: null });
    const rows = await env.DB.prepare(
      `SELECT c.id, c.body, c.status, c.created_at, r.name, c.reader_id = ? AS mine
       FROM comments c JOIN readers r ON r.id = c.reader_id
       WHERE c.slug = ? AND c.ep_no = ? AND c.id < ?
         AND ((c.status = 'visible' AND r.status = 'active') OR c.reader_id = ?)
       ORDER BY c.id DESC LIMIT ?`,
    ).bind(me, slug, no, before, me, COMMENT_PAGE + 1).all();
    const list = rows.results.slice(0, COMMENT_PAGE);
    return json({
      closed: false,
      signed_in: !!reader,
      comments: list.map(c => ({ id: c.id, name: c.name, body: c.body, at: c.created_at, mine: !!c.mine, ...(c.mine ? { status: c.status } : {}) })),
      next: rows.results.length > COMMENT_PAGE ? list[list.length - 1].id : null,
      rules: { max: COMMENT_MAX, reasons: REPORT_REASONS, autoShow: commentsAutoShow(env) },
    });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestPost({ request, env, data, params }) {
  const slug = slugParam(params.slug), no = idParam(params.no), reader = data.session.reader;
  if (reader.terms_version !== TERMS_VERSION) return fail(409, "利用規約が改定されました。アカウントのページで、新しい版への同意をお願いします", "terms_outdated");
  const input = await readJson(request);
  if (!input) return fail(400, "送られた内容が読めません", "bad_json");
  const body = commentBody(input.body);
  if (body.error) return fail(400, body.error, "bad_input");
  try {
    if (!slug || !no || !(await isPublished(env, new URL(request.url).origin, slug, no))) return fail(404, "話が見つかりません", "not_found");
    if (await isClosed(env, slug)) return fail(409, "この作品のコメント欄は閉じられています", "closed");
    const day = await env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE reader_id = ? AND created_at > datetime('now','-1 day')").bind(reader.id).first();
    if (day.n >= COMMENT_PER_DAY) return fail(429, `コメントは1日${COMMENT_PER_DAY}件までです`, "too_many");
    // 前の投稿から時間がたっているときだけ、時刻を書き換えられる。同時に2つ送っても1つしか通らない
    const turn = await env.DB.prepare(
      `UPDATE readers SET last_comment_at = datetime('now')
       WHERE id = ? AND (last_comment_at IS NULL OR last_comment_at <= datetime('now', ?)) RETURNING id`,
    ).bind(reader.id, `-${COMMENT_WAIT} seconds`).first();
    if (!turn) return fail(429, "続けて投稿するには、1分ほど時間をあけてください", "too_fast");
    const status = commentsAutoShow(env) ? "visible" : "pending";
    const c = await env.DB.prepare("INSERT INTO comments (reader_id, slug, ep_no, body, status) VALUES (?, ?, ?, ?, ?) RETURNING id, created_at")
      .bind(reader.id, slug, no, body.value, status).first();
    return json({ comment: { id: c.id, name: reader.name, body: body.value, at: c.created_at, mine: true, status } }, 201);
  } catch (e) {
    return dbFail(e);
  }
}
