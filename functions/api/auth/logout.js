// POST /api/auth/logout … ログアウト。この端末のログイン状態を、サーバー側の記録ごと消す
import { json, dbFail } from "../../_lib/common.js";
import { getCookie, setCookie, sha256, SESSION_COOKIE } from "../../_lib/reader.js";

export async function onRequestPost({ request, env }) {
  const token = getCookie(request, SESSION_COOKIE);
  try {
    if (token && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  } catch (e) {
    return dbFail(e);
  }
  const res = json({ ok: true });
  res.headers.append("Set-Cookie", setCookie(SESSION_COOKIE, "", 0));
  return res;
}
