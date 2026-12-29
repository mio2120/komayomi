// 段階3(読者のログイン・いいね)で共通に使う部品。
// 作者・運営のログイン(Cloudflare Access)とは別の仕組みで、Google の利用者番号と Cookie を使う。
import { textField } from "./common.js";

// Cookie の名前。__Host- を付けると、Secure・Path=/・このサイト専用でないものをブラウザが受け付けない
export const SESSION_COOKIE = "__Host-km_session"; // ログイン状態
export const LOGIN_COOKIE = "__Host-km_login";     // Google とやり取りしている間だけ使う(10分)
export const SESSION_DAYS = 30;
export const NAME_MAX = 20;

const enc = new TextEncoder();
export const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async s => b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));

export function getCookie(request, name) {
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}
// SameSite=Lax … 別のサイトから送られた書き込みには、この Cookie が付かない
export const setCookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

// ログインの設定(鍵とデータベース)がそろっているか。そろうまでは、画面にいいねやログインを出さない
export const readerReady = env => !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

// ログイン後に戻る場所。自サイトの中のパスだけを通す(別のサイトへ飛ばす踏み台にされないため)
export function safePath(to) {
  if (typeof to !== "string" || to.length > 300 || !to.startsWith("/")) return "/account/";
  try {
    const u = new URL(to, "https://site.invalid");
    return u.origin === "https://site.invalid" && !u.pathname.startsWith("//") && !u.pathname.startsWith("/api/") ? u.pathname + u.search : "/account/";
  } catch {
    return "/account/";
  }
}

// Cookie からログイン中の人を探す。ログインしていなければ null。reader が null なら、まだ登録していない人
export async function loadSession(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token || !env.DB) return null;
  const hash = await sha256(token);
  const r = await env.DB.prepare(
    `SELECT s.google_sub, r.id, r.name, r.status, r.terms_version FROM sessions s LEFT JOIN readers r ON r.id = s.reader_id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now')`,
  ).bind(hash).first();
  if (!r) return null;
  return { hash, sub: r.google_sub, reader: r.id ? { id: r.id, name: r.name, status: r.status, terms_version: r.terms_version } : null };
}

// 表示名の検査。運営になりすませる名前は使えない
export function readerName(v) {
  const n = textField(v, { label: "表示名", max: NAME_MAX, required: true });
  if (n.error) return n;
  if (/運営|コマ読み|komayomi/i.test(n.value.normalize("NFKC"))) return { error: "運営とまちがえられる名前は使えません" };
  return n;
}

export const slugParam = s => (/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(String(s)) ? String(s) : null);

// 公開中の作品の slug と話の番号(サイトの data/works.json から読む。5分間覚えておく)。
// 存在しない作品へのいいねやコメントで、データベースに無関係な行を増やされるのを防ぐ。ep を渡すと、その話があるかも見る
let published = { at: 0, works: new Map() };
export async function isPublished(env, origin, slug, ep) {
  if (Date.now() - published.at > 300e3) {
    const res = await env.ASSETS.fetch(new Request(`${origin}/data/works.json`));
    if (!res.ok) throw new Error(`works.json ${res.status}`);
    published = { at: Date.now(), works: new Map(((await res.json()).works || []).map(w => [w.slug, new Set(w.episodes.map(e => e.no))])) };
  }
  const eps = published.works.get(slug);
  return !!eps && (ep === undefined || eps.has(ep));
}

// ===== コメント(S2) =====
export const COMMENT_MAX = 300;
export const COMMENT_WAIT = 60;     // 続けて投稿できるまでの秒数
export const COMMENT_PER_DAY = 30;  // 24時間に投稿できる数
export const COMMENT_PAGE = 20;     // 一度に読み込む数
export const REPORT_LIMIT = 3;      // この人数が通報したら自動で隠し、運営の確認待ちに戻す
export const REPORT_REASONS = ["いやがらせ・攻撃的な内容", "性的・暴力的な内容", "個人情報", "宣伝・迷惑な投稿", "ネタバレ・その他"];

// 最初は運営が確認してから表示する。Pages の環境変数 COMMENTS_AUTO_SHOW を 1 にすると、すぐに表示する
export const commentsAutoShow = env => env.COMMENTS_AUTO_SHOW === "1";

export function commentBody(v) {
  const t = textField(v, { label: "コメント", max: COMMENT_MAX, required: true, multiline: true });
  if (t.error) return t;
  // 全角で書いたものも見つけられるよう、文字の種類をそろえてから調べる
  if (/:\/\/|www\.|[a-z0-9-]{2,}\.(com|net|org|jp|io|dev|me|info|biz|xyz|site|shop|online|top|app|gg|ly|gle|cc|tv|link)(?![a-z0-9])/i.test(t.value.normalize("NFKC"))) {
    return { error: "コメントに URL は書けません" };
  }
  return { value: t.value.replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n") };
}
