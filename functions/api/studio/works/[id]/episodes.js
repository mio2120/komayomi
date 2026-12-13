// POST /api/studio/works/:id/episodes … 話を追加する(話数は自動で次の番号)。送る内容: { title }
// 公開後の作品にも、続きの話を追加できる(話ごとに審査する)。取り下げた作品には追加できない
import { json, fail, readJson, idParam, textField, dbFail, ownWork, auditStmt, LIMITS } from "../../../../_lib/common.js";

export async function onRequestPost({ request, env, data, params }) {
  const id = idParam(params.id);
  if (!id) return fail(404, "作品が見つかりません", "not_found");
  const body = await readJson(request);
  if (!body) return fail(400, "送られた内容が読めません", "bad_json");
  const title = textField(body.title, { label: "話のタイトル", max: LIMITS.title, required: true });
  if (title.error) return fail(400, title.error, "bad_input");
  try {
    const w = await ownWork(env, data.author.id, id);
    if (!w) return fail(404, "作品が見つかりません", "not_found");
    if (w.status === "withdrawn") return fail(409, "取り下げた作品には追加できません", "not_editable");
    const n = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(ep_no), 0) AS last FROM episodes WHERE work_id = ?").bind(id).first();
    if (n.n >= LIMITS.episodesPerWork) return fail(409, `話は${LIMITS.episodesPerWork}話までです`, "too_many");
    const row = await env.DB.prepare("INSERT INTO episodes (work_id, ep_no, title) VALUES (?, ?, ?) RETURNING id, ep_no")
      .bind(id, n.last + 1, title.value).first();
    await auditStmt(env, data.user.email, "create_episode", `episode:${row.id}`).run();
    return json({ ok: true, episode: { id: row.id, work_id: id, ep_no: row.ep_no, title: title.value, status: "draft" } }, 201);
  } catch (e) {
    return dbFail(e);
  }
}
