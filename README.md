# コマ読み PWA 公開手順(Cloudflare Pages / 無料)

1. このフォルダ一式を GitHub のリポジトリにアップロードする(または Cloudflare Pages の「直接アップロード」にフォルダごとドラッグ)
2. Cloudflare Pages でプロジェクトを作成(ビルドコマンドなし、出力ディレクトリはルート)
3. 公開URLがHTTPSで開けることを確認(PWAはHTTPSが必須)
4. 独自ドメインを取得して Pages に接続(任意・年1,000〜2,000円程度)

## 動作確認
- Android Chrome: メニュー →「アプリをインストール」
- iPhone Safari: 共有ボタン →「ホーム画面に追加」
- PC Chrome: DevTools → Application → Manifest / Service Workers で確認、Lighthouseで PWA チェック

## 更新するとき
- sw.js の VERSION を "v3" のように上げると、古いキャッシュが消えて新しい内容に切り替わる

## 注意
- ルート直下(/)で配信する前提です。サブフォルダで配信する場合は、パスを書き換えてください
- 読者の端末に保存する作品の画像は、最近見た300枚まで。変えるときは sw.js の IMAGE_MAX を直す
