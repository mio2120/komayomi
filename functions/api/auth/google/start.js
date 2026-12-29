// GET /api/auth/google/start?to=/戻る場所 … Google のログイン画面へ送る。
// state(他人のログインの混入を防ぐ)・nonce(ログイン情報の使い回しを防ぐ)・PKCE(途中で盗まれた code を使えなくする)を作り、
// 10分だけ有効な Cookie に入れておく。Google には openid だけを求めるので、メールアドレスや名前は届かない
import { b64url, randomToken, readerReady, safePath, setCookie, sha256, LOGIN_COOKIE } from "../../../_lib/reader.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if (!readerReady(env)) return Response.redirect(`${url.origin}/account/?e=not_ready`, 302);
  const state = randomToken(), nonce = randomToken(), verifier = randomToken();
  const to = b64url(new TextEncoder().encode(safePath(url.searchParams.get("to"))));
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID.trim(),
    redirect_uri: `${url.origin}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid",
    state, nonce,
    code_challenge: await sha256(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://accounts.google.com/o/oauth2/v2/auth?${q}`,
      "Set-Cookie": setCookie(LOGIN_COOKIE, [state, nonce, verifier, to].join("."), 600),
    },
  });
}
