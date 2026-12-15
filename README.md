# Inaform

Discord ユーザー向けの予定調整・アンケート PWA フォームアプリです。
HTML / CSS / Vanilla JavaScript のみで構成されており、GitHub Pages（静的ホスティング）と Supabase（PostgreSQL + Discord OAuth2）で動作します。

## 主な機能

- **Ina UI デザインシステム**: プライマリ/セカンダリの2色配色＋警告/エラーのみ、シャドウ・アウトライン・ボーダー完全排他、コンテナ（深さ加算）とグループ（背景透明・外角丸強調）の分離、黄金比スケール、すりガラス粒子トースト通知。
- **Discord ログイン専用**: 表示名とアイコンを自動取得し、1アカウントにつき1回答までをデータベース制約で強制します。
- **6種類の質問要素**:
  - **日付 (`date`)**: 終日の単一/複数選択、期間制限、「該当する日がない」無回答許可
  - **スケジュール (`schedule`)**: カレンダー上のつまみドラッグ＋長押し5倍ズーム15分定規＋時刻チップ調整
  - **単一選択 (`radio`)**: 「その他（自由記述）」オプション対応
  - **複数選択 (`checkbox`)**: 最小/最大選択数の制限対応
  - **プルダウン選択 (`select`)**
  - **記述式 (`text` / `textarea`)**: プレースホルダー・最大文字数制限
- **有効期限とデータ管理**: フォーム有効期限は 1〜30日（既定 7日）。公開中フォームのみ Supabase に保存され、期限切れ後は自動的にアクセス不可になります。下書き・履歴・終了時集計スナップショットはブラウザに保存されます。

## セットアップ手順

### 1. Supabase プロジェクトの準備

1. Supabase で新しいプロジェクトを作成します。
2. SQL Editor を開き、`supabase/schema.sql` の内容をすべて貼り付けて実行します。
3. **Authentication → Providers → Discord** を有効化し、Discord Developer Portal で作成した Client ID / Client Secret を設定します。
4. **Authentication → URL Configuration** の Redirect URLs に GitHub Pages の公開URL（例: `https://<username>.github.io/<repo>/`）およびローカル確認用URL（例: `http://localhost:8080/`）を登録します。
5. Discord Developer Portal の OAuth2 Redirects にも Supabase のコールバック URL（`https://<project-id>.supabase.co/auth/v1/callback`）を登録します。

### 2. アプリへの接続情報設定

`js/config.js` を開き、Supabase の Project URL と anon key を設定します。

```js
export const SUPABASE_URL = "https://your-project-id.supabase.co";
export const SUPABASE_ANON_KEY = "your-supabase-anon-key";
```

### 3. GitHub Pages へのデプロイ

リポジトリを GitHub にプッシュし、**Settings → Pages** からソースブランチを公開するだけです（ビルド不要）。
