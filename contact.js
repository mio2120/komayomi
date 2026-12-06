// コマ読み: 問い合わせ先の設定(利用規約・プライバシーポリシー・削除依頼の3ページで共通)
//
// ★ 運営用のメールアドレスと X アカウントを作ったら、下の2行に書くだけで3ページすべてに反映される。
//   - email: 例 "komayomi.info@example.com"
//   - x:     例 "komayomi_info"(先頭の @ は付けても付けなくてもよい)
//   空("")のままの項目は表示しない。両方とも空なら「窓口は準備中」と表示する。
const KOMAYOMI_CONTACT = {
  email: "",
  x: "",
};

// ===== ここから下は表示の処理(通常は変更不要) =====
// ページ内の class="contact" の要素に、問い合わせ先を入れる。
// メールアドレスはHTMLに直接書かず、ここで組み立てて表示する(迷惑メール用の自動収集に拾われにくくするため)
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const email = KOMAYOMI_CONTACT.email.trim();
  const x = KOMAYOMI_CONTACT.x.trim().replace(/^@/, "");
  const items = [];
  if (email) items.push(`<li>メール:<a href="mailto:${esc(email)}">${esc(email)}</a></li>`);
  if (x) items.push(`<li>X:<a href="https://x.com/${esc(x)}" target="_blank" rel="noopener">@${esc(x)}</a>(ダイレクトメッセージ)</li>`);
  const html = items.length
    ? `<ul>${items.join("")}</ul>`
    : `<p class="note">問い合わせ窓口(メール・X)は現在準備中です。開設しだい、このページに掲載します。</p>`;
  document.querySelectorAll(".contact").forEach(el => { el.innerHTML = html; });
})();
