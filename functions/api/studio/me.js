// GET /api/studio/me … ログイン中の人の情報を返す。
// 段階2の M0(試験)では、あわせて D1(DB)と R2(BUCKET)が Pages から使えるかも返す。
// DB・BUCKET は Pages の設定(バインディング)で結び付ける。未設定なら "未設定" と返す
export async function onRequestGet({ data, env }) {
  let db = "未設定";
  if (env.DB) {
    try {
      const row = await env.DB.prepare("SELECT 1 AS ok").first();
      db = row && row.ok === 1 ? "OK" : "応答が不正";
    } catch (e) {
      db = "エラー: " + e.message;
    }
  }
  let r2 = "未設定";
  if (env.BUCKET) {
    try {
      await env.BUCKET.head("m0-check"); // 存在しなくてもエラーにならなければ使える
      r2 = "OK";
    } catch (e) {
      r2 = "エラー: " + e.message;
    }
  }
  return Response.json({ email: data.user.email, db, r2, checkedAt: new Date().toISOString() });
}
