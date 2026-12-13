// GET /api/studio/me … ログイン中の人と、作者としての状態を返す。
// 招待されていない人にも 200 で返す(author: null)。画面で「招待されていません」と出すため
import { json, GENRES, LIMITS, TERMS_VERSION, REGISTER_STATEMENT, SUBMIT_STATEMENT } from "../../_lib/common.js";

export async function onRequestGet({ data }) {
  const a = data.author;
  return json({
    email: data.user.email,
    author: a ? { id: a.id, pen_name: a.pen_name, links: JSON.parse(a.links || "{}"), status: a.status } : null,
    // 画面で使う決まり(入力の上限・ジャンル・同意の文面)。API と画面で食い違わないよう、ここから渡す
    rules: { genres: GENRES, limits: LIMITS, termsVersion: TERMS_VERSION, registerStatement: REGISTER_STATEMENT, submitStatement: SUBMIT_STATEMENT },
    checkedAt: new Date().toISOString(),
  });
}
