// GET /api/studio/me … ログイン中の人と、作者としての状態を返す。
// 招待されていない人にも 200 で返す(author: null)。画面で「招待されていません」と出すため
import { json, dbFail, agreedVersion, GENRES, LIMITS, TERMS_VERSION, REGISTER_STATEMENT, SUBMIT_STATEMENT, SUPPORT_SERVICES, SUPPORT_STATEMENT } from "../../_lib/common.js";

export async function onRequestGet({ env, data }) {
  const a = data.author;
  let agreed = null;
  if (a && a.status === "active") {
    try { agreed = await agreedVersion(env, a.id); } catch (e) { return dbFail(e); }
  }
  return json({
    email: data.user.email,
    // terms_version … 作者が最後に同意した規約の版。rules.termsVersion と違えば、画面で同意し直してもらう
    author: a ? { id: a.id, pen_name: a.pen_name, links: JSON.parse(a.links || "{}"), status: a.status, terms_version: agreed } : null,
    // 画面で使う決まり(入力の上限・ジャンル・同意の文面)。API と画面で食い違わないよう、ここから渡す
    rules: { genres: GENRES, limits: LIMITS, termsVersion: TERMS_VERSION, registerStatement: REGISTER_STATEMENT, submitStatement: SUBMIT_STATEMENT, supportStatement: SUPPORT_STATEMENT, supportServices: Object.values(SUPPORT_SERVICES) },
    checkedAt: new Date().toISOString(),
  });
}
