// GET /api/auth/google/callback?code=…&state=… … Google から戻ってきたときの処理。
// code をログイン情報(id_token)に引き換え、確かめてからログイン状態を作る。
// 失敗したときは /account/?e=原因 に送り、画面で説明する
import { getCookie, randomToken, readerReady, safePath, setCookie, sha256, LOGIN_COOKIE, SESSION_COOKIE, SESSION_DAYS } from "../../../_lib/reader.js";

const decode = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)));

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const go = (path, cookies = []) => {
    const headers = new Headers({ Location: url.origin + path });
    for (const c of [setCookie(LOGIN_COOKIE, "", 0), ...cookies]) headers.append("Set-Cookie", c);
    return new Response(null, { status: 302, headers });
  };
  if (!readerReady(env)) return go("/account/?e=not_ready");

  const [state, nonce, verifier, to64] = getCookie(request, LOGIN_COOKIE).split(".");
  if (!state || !nonce || !verifier || url.searchParams.get("state") !== state) return go("/account/?e=expired");
  const code = url.searchParams.get("code");
  if (!code) return go("/account/?e=cancelled"); // 利用者が Google の画面で取りやめたとき

  let claims;
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, code_verifier: verifier, grant_type: "authorization_code",
        client_id: env.GOOGLE_CLIENT_ID.trim(), client_secret: env.GOOGLE_CLIENT_SECRET.trim(),
        redirect_uri: `${url.origin}/api/auth/google/callback`,
      }).toString(),
    });
    if (!res.ok) { console.error("Google token", res.status); return go("/account/?e=google"); }
    // id_token は Google から直接(HTTPS で)受け取ったものなので、署名の代わりに通信の相手で本物と判断できる(OpenID Connect の決まり)
    claims = JSON.parse(decode(String((await res.json()).id_token).split(".")[1]));
  } catch (e) {
    console.error("Google token", String(e && e.message));
    return go("/account/?e=google");
  }
  const ok = ["https://accounts.google.com", "accounts.google.com"].includes(claims.iss)
    && claims.aud === env.GOOGLE_CLIENT_ID.trim() && claims.nonce === nonce
    && claims.exp > Date.now() / 1000 && typeof claims.sub === "string" && claims.sub;
  if (!ok) return go("/account/?e=google");

  let to = "/account/";
  try { to = safePath(decode(to64 || "")); } catch { /* 読めなければアカウントのページへ */ }
  try {
    const reader = await env.DB.prepare("SELECT id, status FROM readers WHERE google_sub = ?").bind(claims.sub).first();
    if (reader && reader.status === "suspended") return go("/account/?e=suspended");
    const token = randomToken();
    // まだ登録していない人のログイン状態は1時間だけ
    const life = reader ? `+${SESSION_DAYS} days` : "+1 hours";
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')"),
      env.DB.prepare("INSERT INTO sessions (token_hash, google_sub, reader_id, expires_at) VALUES (?, ?, ?, datetime('now', ?))")
        .bind(await sha256(token), claims.sub, reader ? reader.id : null, life),
    ]);
    return go(reader ? to : `/account/?to=${encodeURIComponent(to)}`,
      [setCookie(SESSION_COOKIE, token, reader ? SESSION_DAYS * 86400 : 3600)]);
  } catch (e) {
    console.error("login", String(e && e.message));
    return go("/account/?e=db");
  }
}
