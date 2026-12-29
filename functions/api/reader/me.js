// GET    /api/reader/me … ログインの状態。ログインしていない人にも 200 で返す
// PATCH  /api/reader/me … 表示名を変える。送る内容: { name }
// DELETE /api/reader/me … 退会。読者の情報・ログイン状態・いいね・コメント・通報を消す。送る内容: { confirm: true }
import { json, fail, readJson, dbFail, TERMS_VERSION } from "../../_lib/common.js";
import { readerName, readerReady, setCookie, NAME_MAX, SESSION_COOKIE } from "../../_lib/reader.js";

export function onRequestGet({ env, data }) {
  const s = data.session;
  return json({
    ready: readerReady(env),
    signed_in: !!s,
    reader: s && s.reader ? { name: s.reader.name, status: s.reader.status, terms_version: s.reader.terms_version } : null,
    rules: { nameMax: NAME_MAX, termsVersion: TERMS_VERSION },
  });
}

export async function onRequestPatch({ request, env, data }) {
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const name = readerName(body.name);
  if (name.error) return fail(400, name.error, "bad_input");
  try {
    await env.DB.prepare("UPDATE readers SET name = ? WHERE id = ?").bind(name.value, data.session.reader.id).run();
    return json({ ok: true, name: name.value });
  } catch (e) {
    return dbFail(e);
  }
}

export async function onRequestDelete({ request, env, data }) {
  const body = await readJson(request);
  if (!body || body.confirm !== true) return fail(400, "退会の確認ができませんでした", "not_confirmed");
  const id = data.session.reader.id;
  try {
    await env.DB.batch([
      // この人のいいねの分だけ数を減らしてから、読者を消す(ログイン状態・いいね・コメント・通報は一緒に消える)
      env.DB.prepare("UPDATE work_stats SET likes = MAX(likes - 1, 0) WHERE slug IN (SELECT slug FROM likes WHERE reader_id = ?)").bind(id),
      env.DB.prepare("DELETE FROM readers WHERE id = ?").bind(id),
    ]);
  } catch (e) {
    return dbFail(e);
  }
  const res = json({ ok: true });
  res.headers.append("Set-Cookie", setCookie(SESSION_COOKIE, "", 0));
  return res;
}
