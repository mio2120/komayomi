// POST /api/reader/register … Google でログインした後の、最初の登録(表示名と規約への同意)。
// 送る内容: { name, agree: true }
import { json, fail, readJson, dbFail, TERMS_VERSION } from "../../_lib/common.js";
import { getCookie, readerName, setCookie, SESSION_COOKIE, SESSION_DAYS } from "../../_lib/reader.js";

export async function onRequestPost({ request, env, data }) {
  const s = data.session;
  if (s.reader) return fail(409, "すでに登録しています", "already_registered");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const name = readerName(body.name);
  if (name.error) return fail(400, name.error, "bad_input");
  if (body.agree !== true) return fail(400, "利用規約とプライバシーポリシーへの同意が必要です", "not_agreed");
  try {
    await env.DB.batch([
      // 2つの画面で同時に登録しても1人になるよう、同じ Google の番号なら何もしない
      env.DB.prepare("INSERT INTO readers (google_sub, name, terms_version) VALUES (?, ?, ?) ON CONFLICT (google_sub) DO NOTHING")
        .bind(s.sub, name.value, TERMS_VERSION),
      env.DB.prepare("UPDATE sessions SET reader_id = (SELECT id FROM readers WHERE google_sub = ?), expires_at = datetime('now', ?) WHERE token_hash = ?")
        .bind(s.sub, `+${SESSION_DAYS} days`, s.hash),
    ]);
  } catch (e) {
    return dbFail(e);
  }
  const res = json({ ok: true, name: name.value }, 201);
  // 仮のログイン(1時間)を、通常の期間に延ばす
  res.headers.append("Set-Cookie", setCookie(SESSION_COOKIE, getCookie(request, SESSION_COOKIE), SESSION_DAYS * 86400));
  return res;
}
