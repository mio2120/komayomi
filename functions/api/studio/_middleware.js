// 作者向け API(/api/studio/*)の入口。すべてのリクエストで、Cloudflare Access のログイン情報を確かめる。
//
// Access でログインした人のリクエストには、Access が署名した情報(JWT)が Cf-Access-Jwt-Assertion ヘッダーで付く。
// その署名を Access の公開鍵で検証し、発行元(チームのドメイン)と宛先(アプリの AUD)が正しいかを見る。
// 確かめられなければ 401 を返す(設定が足りないときも通さない)。
//
// Pages の設定で入れる値(環境変数):
//   ACCESS_TEAM_DOMAIN … 例: komayomi.cloudflareaccess.com(Zero Trust のチームのドメイン)
//   ACCESS_AUD         … Access のアプリの「Application Audience (AUD) Tag」

const b64url = s => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
};
const decodeJson = part => JSON.parse(new TextDecoder().decode(b64url(part)));

// 公開鍵は1時間覚えておく(鍵が入れ替わって見つからないときは取り直す)
let certs = { at: 0, keys: [] };
async function getKey(issuer, kid) {
  const fresh = Date.now() - certs.at < 3600e3;
  if (!fresh || !certs.keys.some(k => k.kid === kid)) {
    const res = await fetch(`${issuer}/cdn-cgi/access/certs`);
    if (!res.ok) return null;
    certs = { at: Date.now(), keys: (await res.json()).keys || [] };
  }
  const jwk = certs.keys.find(k => k.kid === kid);
  if (!jwk) return null;
  return crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}

async function verifyAccess(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return null;
  try {
    const header = decodeJson(h), payload = decodeJson(p);
    const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
    const key = await getKey(issuer, header.kid);
    if (!key) return null;
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const now = Date.now() / 1000;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (payload.iss !== issuer || !aud.includes(env.ACCESS_AUD)) return null;
    if (!payload.exp || payload.exp < now || (payload.nbf && payload.nbf > now)) return null;
    if (!payload.email) return null; // 人のログインだけを通す(プログラム用の鍵は M4 で別に扱う)
    return payload;
  } catch {
    return null;
  }
}

export async function onRequest(context) {
  const user = await verifyAccess(context.request, context.env);
  if (!user) {
    return Response.json({ error: "ログインが確認できません" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  context.data.user = { email: user.email };
  const res = await context.next();
  // 個人ごとの内容なので、ブラウザや途中の経路に保存させない
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "no-store");
  return out;
}
