// コマ読み: 問い合わせ先の設定(利用規約・プライバシーポリシー・削除依頼・作者向けの案内の4ページで共通)
//
// ★ 運営用のメールアドレスと X アカウントを作ったら、下の2行に書くだけで3ページすべてに反映される。
//   - email: 例 "komayomi.info@example.com"
//   - x:     例 "komayomi_info"(先頭の @ は付けても付けなくてもよい)
//   - form:  問い合わせフォーム(Google フォームなど)の URL。例 "https://forms.gle/xxxx"
//            審査が遅れているときの問い合わせ先として、作者向けの案内で class="contact-form" の場所にも表示する
//   空("")のままの項目は表示しない。すべて空なら「窓口は準備中」と表示する。
const KOMAYOMI_CONTACT = {
  email: "komayomi604@gmail.com",
  x: "komayomi_1219",
  form: "https://forms.gle/AFJXgSRGn1nrXx5W8",
  // 掲載の応募フォーム。class="apply-form" の場所(作者向けの案内など)にリンクとして表示する
  apply: "https://forms.gle/McWUYTtpdYNeAjR39",
};

// ===== ここから下は表示の処理(通常は変更不要) =====
// ページ内の class="contact" の要素に、問い合わせ先を入れる。
// メールアドレスはHTMLに直接書かず、ここで組み立てて表示する(迷惑メール用の自動収集に拾われにくくするため)
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const email = KOMAYOMI_CONTACT.email.trim();
  const x = KOMAYOMI_CONTACT.x.trim().replace(/^@/, "");
  const form = (KOMAYOMI_CONTACT.form || "").trim();
  const formOk = /^https:\/\//.test(form);
  const items = [];
  if (formOk) items.push(`<li>問い合わせフォーム:<a href="${esc(form)}" target="_blank" rel="noopener">フォームを開く</a></li>`);
  if (email) items.push(`<li>メール:<a href="mailto:${esc(email)}">${esc(email)}</a></li>`);
  if (x) items.push(`<li>X:<a href="https://x.com/${esc(x)}" target="_blank" rel="noopener">@${esc(x)}</a>(ダイレクトメッセージ)</li>`);
  const html = items.length
    ? `<ul>${items.join("")}</ul>`
    : `<p class="note">問い合わせ窓口(メール・X)は現在準備中です。開設しだい、このページに掲載します。</p>`;
  document.querySelectorAll(".contact").forEach(el => { el.innerHTML = html; });
  // 応募フォームを案内する場所
  const apply = (KOMAYOMI_CONTACT.apply || "").trim();
  document.querySelectorAll(".apply-form").forEach(el => {
    if (/^https:\/\//.test(apply)) el.innerHTML = `<a href="${esc(apply)}" target="_blank" rel="noopener">応募フォーム</a>`;
  });
  // 問い合わせフォームだけを案内する場所(作者向けの案内の「審査が遅れているとき」など)
  document.querySelectorAll(".contact-form").forEach(el => {
    el.innerHTML = formOk
      ? `<a href="${esc(form)}" target="_blank" rel="noopener">問い合わせフォーム</a>`
      : `問い合わせフォーム(現在準備中です。開設までは下の「お問い合わせ」の窓口へ)`;
  });
})();
