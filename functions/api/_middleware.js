// API(/api/*)全体の入口。作者・運営の API では Cloudflare Access のログイン情報を、
// 読者の API では自前のログイン(Google+Cookie)を確かめる。
//
// 場所ごとに Access のアプリ(=宛先 AUD)を分けている:
//   /api/studio/* … 作者向け。Access アプリ「作者ページ」の AUD(ACCESS_AUD)
//   /api/admin/*  … 運営向け。Access アプリ「運営ページ」の AUD(ACCESS_AUD_ADMIN)。
//                   さらに ADMIN_EMAILS に載っているメールアドレスだけを通す(Access の設定と二重に確かめる)
//   /api/reader/*・/api/auth/* … 読者向け(段階3)。Access は通らない。下の readerArea で確かめる
//   それ以外の /api/* … 404
//
// Access でログインした人のリクエストには、Access が署名した情報(JWT)が Cf-Access-Jwt-Assertion ヘッダーで付く。
// その署名を Access の公開鍵で検証し、発行元(チームのドメイン)と宛先(AUD)が正しいかを見る。
// 確かめられなければ 401(運営でなければ 403)を返し、原因の種類(reason)を添える。秘密の値は返さない。
//
// Pages の設定で入れる値(環境変数):
//   ACCESS_TEAM_DOMAIN … 例: komayomi.cloudflareaccess.com(Zero Trust のチームのドメイン)
//   ACCESS_AUD         … Access アプリ「作者ページ」の AUD Tag
//   ACCESS_AUD_ADMIN   … Access アプリ「運営ページ」の AUD Tag
//   ADMIN_EMAILS       … 運営のメールアドレス(複数ならカンマ区切り)
//   TOOLS_CLIENT_ID    … 手元のツール用のサービストークンの Client ID(M4。Access アプリ「運営ページ」の Service Auth ルールに入れたもの)
//
// 作者の API(/api/studio/*)では、ログインしたメールアドレスを D1 の authors で探し、context.data.author に入れる

import { loadSession } from "../_lib/reader.js";

const AREAS = [
  { prefix: "/api/studio/", audVar: "ACCESS_AUD", admin: false },
  { prefix: "/api/admin/", audVar: "ACCESS_AUD_ADMIN", admin: true },
];

const b64url = s => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
};
const decodeJson = part => JSON.parse(new TextDecoder().decode(b64url(part)));
const json = (body, status) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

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

// 失敗したときは原因の種類(reason)を返す。秘密の値やログイン情報そのものは返さない
async function verifyAccess(request, teamDomain, wantAud) {
  const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });
  if (!teamDomain || !wantAud) return fail("not_configured", { teamDomainSet: !!teamDomain, audSet: !!wantAud });
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return fail("no_token");
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return fail("bad_format");
  try {
    const header = decodeJson(h), payload = decodeJson(p);
    const issuer = `https://${String(teamDomain).trim()}`;
    const key = await getKey(issuer, header.kid);
    if (!key) return fail("key_not_found", { expectedIssuer: issuer });
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return fail("bad_signature");
    // 発行元(チームのドメイン)と宛先(AUD)は秘密ではないので、食い違いが分かるよう両方を返す
    if (payload.iss !== issuer) return fail("issuer_mismatch", { expectedIssuer: issuer, tokenIssuer: payload.iss });
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const want = String(wantAud).trim();
    if (!aud.includes(want)) return fail("audience_mismatch", { expectedAud: want, tokenAud: aud });
    const now = Date.now() / 1000;
    if (!payload.exp || payload.exp < now || (payload.nbf && payload.nbf > now)) return fail("expired");
    // 人のログインにはメールアドレスがある。サービストークン(手元のツール用の鍵)には common_name(Client ID)がある
    if (!payload.email && !payload.common_name) return fail("no_email");
    return { ok: true, payload };
  } catch {
    return fail("bad_format");
  }
}

// 作者の状態で、使える API を分ける
//   招待されていない … /api/studio/me だけ(「招待されていません」と表示するため)
//   invited(招待済み・未登録)… me と register(初回登録)だけ
//   active(登録済み)… すべて
//   suspended(停止中)… なし
async function loadAuthor(env, email, pathname) {
  if (!env.DB) return { response: json({ error: "データベースが結び付けられていません", reason: "db_not_bound" }, 500) };
  let author;
  try {
    author = await env.DB.prepare("SELECT id, email, pen_name, links, is_minor, status FROM authors WHERE email = ?").bind(email).first();
  } catch (e) {
    const missing = /no such table/i.test(String(e.message));
    return { response: json({ error: missing ? "データベースの表がまだ作られていません" : "データベースの読み取りに失敗しました", reason: missing ? "schema_missing" : "db_error" }, 500) };
  }
  const open = ["/api/studio/me"];
  if (!author && !open.includes(pathname)) return { response: json({ error: "招待されていないメールアドレスです", reason: "not_invited" }, 403) };
  if (author && author.status === "suspended") return { response: json({ error: "このアカウントは停止中です", reason: "suspended" }, 403) };
  if (author && author.status !== "active" && ![...open, "/api/studio/register"].includes(pathname)) {
    return { response: json({ error: "先に作者登録をしてください", reason: "not_registered" }, 403) };
  }
  return { author: author || null };
}

// 手元のツール(tools/scripts/cli.js)がサービストークンで使える API。これ以外は人のログインが必要
const TOOL_ROUTES = [
  ["GET", /^\/api\/admin\/approved$/],
  ["GET", /^\/api\/admin\/links$/],
  ["GET", /^\/api\/admin\/pages\/\d+\/image$/],
  ["POST", /^\/api\/admin\/episodes\/\d+\/published$/],
  ["POST", /^\/api\/admin\/works\/\d+\/withdrawn$/],
];
const clientId = s => String(s || "").trim().replace(/\.access$/, "");

const adminList = env => String(env.ADMIN_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

// 読者の API(段階3)。読み取りは誰でもできる。書き込みは、自サイトの画面から送られた、ログイン中の人だけ
//   ログインのみ(未登録)… register だけ
//   active … すべて
//   suspended(停止中)… 書き込み不可
async function readerArea(context, url) {
  const { request, env } = context;
  const write = !["GET", "HEAD"].includes(request.method);
  if (write && request.headers.get("Origin") !== url.origin) {
    return json({ error: "このサイトの画面から操作してください", reason: "bad_origin" }, 403);
  }
  if (url.pathname.startsWith("/api/auth/")) return finish(context);
  try {
    context.data.session = await loadSession(request, env);
  } catch (e) {
    console.error("session", String(e && e.message));
    return json({ error: "ログインの状態を確かめられませんでした", reason: "db_error" }, 500);
  }
  if (write) {
    const s = context.data.session;
    if (!s) return json({ error: "ログインしてください", reason: "not_signed_in" }, 401);
    if (!s.reader && url.pathname !== "/api/reader/register") return json({ error: "先に表示名を登録してください", reason: "not_registered" }, 403);
    if (s.reader && s.reader.status !== "active") return json({ error: "このアカウントは停止中です", reason: "suspended" }, 403);
  }
  return finish(context);
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/reader/") || url.pathname.startsWith("/api/auth/")) return readerArea(context, url);
  const area = AREAS.find(a => url.pathname.startsWith(a.prefix));
  if (!area) return json({ error: "見つかりません" }, 404);

  const r = await verifyAccess(request, env.ACCESS_TEAM_DOMAIN, env[area.audVar]);
  if (!r.ok) {
    const { ok, ...detail } = r;
    return json({ error: "ログインが確認できません", ...detail }, 401);
  }

  // サービストークン(手元のツール)。運営の API のうち TOOL_ROUTES だけ、TOOLS_CLIENT_ID と一致する鍵で使える。
  // ブラウザからは送れない鍵なので、Origin の確認はしない
  if (!r.payload.email) {
    const want = clientId(env.TOOLS_CLIENT_ID);
    if (!area.admin || !want || clientId(r.payload.common_name) !== want) {
      return json({ error: "この鍵では使えません", reason: "service_token_not_allowed" }, 403);
    }
    if (!TOOL_ROUTES.some(([m, re]) => m === request.method && re.test(url.pathname))) {
      return json({ error: "この鍵では使えない API です", reason: "tool_route_not_allowed" }, 403);
    }
    context.data.user = { email: "tools", admin: true, tool: true };
    return finish(context);
  }

  // 書き込み(GET・HEAD 以外)は、自サイトの画面から送られたものだけ受け付ける(別のサイトからの操作を防ぐ)
  if (!["GET", "HEAD"].includes(request.method) && request.headers.get("Origin") !== url.origin) {
    return json({ error: "このサイトの画面から操作してください", reason: "bad_origin" }, 403);
  }

  const email = String(r.payload.email).toLowerCase();
  if (area.admin) {
    const admins = adminList(env);
    if (!admins.length) return json({ error: "運営の設定がありません", reason: "admins_not_configured" }, 403);
    if (!admins.includes(email)) return json({ error: "運営のページです", reason: "not_admin" }, 403);
  }
  context.data.user = { email, admin: area.admin };

  // 作者の API は、D1 の招待済みの作者だけが使える(Access の許可と二重に確かめる)
  if (!area.admin) {
    const a = await loadAuthor(env, email, url.pathname);
    if (a.response) return a.response;
    context.data.author = a.author;
  }
  return finish(context);
}

async function finish(context) {
  const res = await context.next();
  // 個人ごとの内容なので、ブラウザや途中の経路に保存させない。
  // ただし処理側が Cache-Control を決めたもの(作者が自分の画像を見るときの private など)はそのまま
  const out = new Response(res.body, res);
  if (!res.headers.has("Cache-Control")) out.headers.set("Cache-Control", "no-store");
  return out;
}
