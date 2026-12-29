// POST /api/reader/agree … 規約が改定された後の、読者の同意し直し。送る内容: { agree: true }
import { json, fail, readJson, dbFail, TERMS_VERSION } from "../../_lib/common.js";

export async function onRequestPost({ request, env, data }) {
  const body = await readJson(request);
  if (!body || body.agree !== true) return fail(400, "利用規約とプライバシーポリシーへの同意が必要です", "not_agreed");
  try {
    await env.DB.prepare("UPDATE readers SET terms_version = ? WHERE id = ?").bind(TERMS_VERSION, data.session.reader.id).run();
    return json({ ok: true, terms_version: TERMS_VERSION });
  } catch (e) {
    return dbFail(e);
  }
}
