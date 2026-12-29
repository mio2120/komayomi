// 段階2(投稿・審査)の API で共通に使う決まりと小さな部品。
// このファイルには onRequest などの書き出しがないので、URL(ルート)にはならない。

// 規約の版。規約を改訂したら、この日付も変える(同意の記録 consents に残る)
export const TERMS_VERSION = "2026-12-31";

// 作者登録のときに同意してもらう文面
export const REGISTER_STATEMENT =
  "利用規約(" + TERMS_VERSION + "版)とプライバシーポリシーを読み、同意しました。";

// 作者が最後に同意した規約の版(作者登録・規約の改定時の同意。作品ごとの同意は含めない)。未同意なら null
export async function agreedVersion(env, authorId) {
  const r = await env.DB.prepare(
    "SELECT terms_version FROM consents WHERE author_id = ? AND work_id IS NULL ORDER BY id DESC LIMIT 1",
  ).bind(authorId).first();
  return r ? r.terms_version : null;
}

// 審査に出すときに同意してもらう文面(画面にも同じものを表示する)
export const SUBMIT_STATEMENT = [
  "この話は自分が作ったもの、または掲載する権利を持っているものです。AI を使った場合は、作品の情報にそのことを書いています。",
  "全年齢向けの内容です(性的・暴力的な表現が過度でない)。",
  "コマ読みでの掲載(試し読み・表紙の表示・共有画像を含む)を許可します。著作権は自分のままで、いつでも取り下げを申し出られることを理解しています。",
].join("\n");

// 応援リンクを登録するときに確かめてもらう文面(画面にも同じものを表示する)
export const SUPPORT_STATEMENT = "応援リンクのページは自分のもので、全年齢向けの内容です。支払いや返金は、リンク先のサービスの決まりに従って行われ、コマ読みは関わらないことを理解しています。18歳未満の場合は、保護者の同意を得ています。";

export const GENRES = ["SF", "ファンタジー", "学園", "恋愛", "コメディ", "日常", "ミステリー", "アクション", "ホラー", "その他"];

export const LIMITS = {
  penName: 30,
  title: 60,
  blurb: 300, aiNote: 100,
  note: 300,
  reviewNote: 500,     // 差し戻しの理由
  worksPerAuthor: 20,
  episodesPerWork: 200,
  pagesPerEpisode: 60,   // 手元のツールと同じ
  imageBytes: 1024 * 1024, // 1枚 1MB まで(ブラウザで変換してから送る)
};

// 作者が中身を変えられる状態(下書きと差し戻し)
export const EDITABLE = ["draft", "rejected"];

export const json = (body, status = 200) => Response.json(body, { status });
export const fail = (status, error, reason, extra = {}) => Response.json({ error, reason, ...extra }, { status });

// URL の中の番号(1以上の整数)
export const idParam = s => (/^[1-9]\d{0,8}$/.test(String(s)) ? Number(s) : null);

export async function readJson(request) {
  try {
    const v = await request.json();
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

// 文字の入力を検査する。前後の空白を取り、改行は blurb のように multiline のときだけ残す
export function textField(v, { label, max, required = false, multiline = false }) {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") return { error: `${label}の形式が正しくありません` };
  let s = v.replace(/\r\n?/g, "\n");
  s = multiline ? s.replace(/[^\S\n]+/g, " ") : s.replace(/\s+/g, " ");
  s = s.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim();
  if (required && !s) return { error: `${label}を入力してください` };
  if ([...s].length > max) return { error: `${label}は${max}文字以内にしてください` };
  return { value: s };
}

// 作品ページに出してよいリンク。tools/scripts/cli.js の normalizeLinks と同じ決まり
// (x はアカウント名でもURLでもよい。pixiv・site は http(s) のURLだけ)。決まりに合わないものは error を返す
// 応援リンクに使えるサービス。成人向けや詐欺のページに誘導されないよう、決めたものだけにする。
// 同じ一覧が tools/scripts/cli.js にもある(片方を変えたら、もう片方も変える)
export const SUPPORT_SERVICES = { "fanbox.cc": "pixivFANBOX", "ofuse.me": "OFUSE", "ko-fi.com": "Ko-fi", "booth.pm": "BOOTH", "buymeacoffee.com": "Buy Me a Coffee" };
// 応援リンクの URL を検査する。使えれば { url, name }、使えなければ null
// (https だけ。よく似た別のドメインや、サービスのトップページは断る)
export function supportLink(s) {
  let u;
  try { u = new URL(String(s).trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\./, "");
  const base = Object.keys(SUPPORT_SERVICES).find(d => host === d || host.endsWith("." + d));
  if (!base || u.protocol !== "https:" || u.username || u.password || u.port || u.href.length > 200) return null;
  if (host === base && u.pathname === "/") return null;
  return { url: u.href, name: SUPPORT_SERVICES[base] };
}

export function linksField(links) {
  const out = {};
  if (links === undefined || links === null) return { value: out };
  if (typeof links !== "object" || Array.isArray(links)) return { error: "リンクの形式が正しくありません" };
  const isUrl = s => /^https?:\/\/[^\s"<>]+$/.test(s) && s.length <= 200;
  const x = typeof links.x === "string" ? links.x.trim() : "";
  if (x) {
    if (isUrl(x)) out.x = x;
    else if (/^@?[A-Za-z0-9_]{1,15}$/.test(x)) out.x = "https://x.com/" + x.replace(/^@/, "");
    else return { error: "X はアカウント名(@から始まる英数字)か URL を入力してください" };
  }
  for (const [k, label] of [["pixiv", "pixiv"], ["site", "サイト"]]) {
    const v = typeof links[k] === "string" ? links[k].trim() : "";
    if (!v) continue;
    if (!isUrl(v)) return { error: `${label}は http:// か https:// から始まる URL を入力してください` };
    out[k] = v;
  }
  const support = typeof links.support === "string" ? links.support.trim() : "";
  if (support) {
    const s = supportLink(support);
    if (!s) return { error: `応援リンクは、${Object.values(SUPPORT_SERVICES).join("・")} の自分のページの URL(https:// から始まるもの)を入力してください` };
    out.support = s.url;
  }
  return { value: out };
}

// 作品の入力を検査する(作成と更新で共通)
export function workFields(body) {
  const title = textField(body.title, { label: "タイトル", max: LIMITS.title, required: true });
  if (title.error) return { error: title.error };
  if (!GENRES.includes(body.genre)) return { error: "ジャンルを一覧から選んでください" };
  const blurb = textField(body.blurb, { label: "あらすじ", max: LIMITS.blurb, multiline: true });
  if (blurb.error) return { error: blurb.error };
  // AI の使用:使ったら ai_used: true と、任意で使い方の説明(作品ページに表示する)
  const ai_used = body.ai_used === true;
  const note = textField(ai_used ? body.ai_note : "", { label: "AI の使い方", max: LIMITS.aiNote });
  if (note.error) return { error: note.error };
  return { value: { title: title.value, genre: body.genre, blurb: blurb.value, ai_used, ai_note: note.value } };
}

// D1 の失敗を、画面に出せる形にする
export function dbFail(e) {
  const missing = /no such table/i.test(String(e && e.message));
  return fail(500, missing ? "データベースの表がまだ作られていません" : "データベースの処理に失敗しました", missing ? "schema_missing" : "db_error");
}

// ログイン中の作者の話を、作品と一緒に取り出す(他人の話なら null)
export function ownEpisode(env, authorId, episodeId) {
  return env.DB.prepare(
    `SELECT e.id, e.work_id, e.ep_no, e.title, e.status, e.review_note, e.submitted_at, e.reviewed_at,
            w.title AS work_title, w.status AS work_status
     FROM episodes e JOIN works w ON w.id = e.work_id
     WHERE e.id = ? AND w.author_id = ?`,
  ).bind(episodeId, authorId).first();
}

export function ownWork(env, authorId, workId) {
  return env.DB.prepare("SELECT * FROM works WHERE id = ? AND author_id = ?").bind(workId, authorId).first();
}

export const auditStmt = (env, actor, action, target, detail = "") =>
  env.DB.prepare("INSERT INTO audit_log (actor, action, target, detail) VALUES (?, ?, ?, ?)").bind(actor, action, target, detail);

// 画像の中身を先頭のバイトで確かめる(拡張子や Content-Type は信用しない)
export function sniffImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  const ascii = (i, n) => String.fromCharCode(...buf.subarray(i, i + n));
  if (buf.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  return null;
}

// R2 の画像をまとめて消す(1回に1000個まで)。D1 の記録を消した後に呼ぶ。
// 失敗しても画像が非公開の置き場に残るだけなので、操作そのものは成功として扱い、ログに残す
export async function deleteImages(env, keys) {
  try {
    for (let i = 0; i < keys.length; i += 1000) await env.BUCKET.delete(keys.slice(i, i + 1000));
  } catch (e) {
    console.error("R2 の画像を消せませんでした", keys.length, String(e && e.message));
  }
}

// R2 のキーの末尾(ランダムな部分)。画像の URL に付けて、差し替えたらブラウザが取り直すようにする
export const keyVersion = key => String(key).split("/").pop().split(".")[0].slice(0, 8);
