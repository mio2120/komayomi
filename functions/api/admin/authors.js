// GET  /api/admin/authors … 招待した作者の一覧(suspend_note は最後に停止したときの理由)
// POST /api/admin/authors … 作者を招待する。送る内容: { email, pen_name, is_minor, guardian_ok, note }
//   未成年(is_minor)は、保護者の同意を確認済み(guardian_ok)のときだけ招待できる。
//   招待したメールアドレスは、Cloudflare Access の「作者ページ」の許可ルールにも運営が追加する(docs/m2-setup.md)
import { json, fail, readJson, textField, dbFail, auditStmt, LIMITS } from "../../_lib/common.js";

export async function onRequestGet({ env }) {
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  try {
    const rows = await env.DB.prepare(
      `SELECT a.id, a.email, a.pen_name, a.is_minor, a.status, a.invited_at, a.note,
              (SELECT COUNT(*) FROM works w WHERE w.author_id = a.id) AS work_count,
              (SELECT l.detail FROM audit_log l WHERE l.target = 'author:' || a.id AND l.action = 'suspend'
               ORDER BY l.id DESC LIMIT 1) AS suspend_note
       FROM authors a ORDER BY a.id DESC LIMIT 500`,
    ).all();
    return json({ authors: rows.results });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestPost({ request, env, data }) {
  if (!env.DB) return fail(500, "データベースが結び付けられていません", "db_not_bound");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) || email.length > 254) {
    return fail(400, "メールアドレスの形式が正しくありません", "bad_input");
  }
  const pen = textField(body.pen_name, { label: "ペンネーム(仮)", max: LIMITS.penName, required: true });
  if (pen.error) return fail(400, pen.error, "bad_input");
  const note = textField(body.note, { label: "メモ", max: LIMITS.note, multiline: true });
  if (note.error) return fail(400, note.error, "bad_input");
  const minor = body.is_minor === true;
  if (minor && body.guardian_ok !== true) return fail(400, "未成年の作者は、保護者の同意を確認してから招待してください", "guardian_required");
  try {
    const dup = await env.DB.prepare("SELECT id FROM authors WHERE email = ?").bind(email).first();
    if (dup) return fail(409, "このメールアドレスは招待済みです", "already_invited");
    const row = await env.DB.prepare("INSERT INTO authors (email, pen_name, is_minor, note) VALUES (?, ?, ?, ?) RETURNING id")
      .bind(email, pen.value, minor ? 1 : 0, note.value).first();
    await auditStmt(env, data.user.email, "invite", `author:${row.id}`, minor ? "minor,guardian_ok" : "").run();
    return json({ ok: true, author: { id: row.id, email, pen_name: pen.value, status: "invited" } }, 201);
  } catch (e) {
    return dbFail(e);
  }
}
