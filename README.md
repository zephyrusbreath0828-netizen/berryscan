# BerryScan v1.0.0 — イチゴ果肉色アナライザー

イチゴ果実断面画像から果肉領域を抽出し、**RGB / HSV / CIELAB** を算出して
**Red Index・赤色面積率・色ムラ指数・果肉色スコア** を自動評価する研究・育種支援 PWA です。

- スマートフォン（Android / iPhone）・PC で利用可能な完全レスポンシブ
- PWA（ホーム画面追加・オフライン起動）
- **解析結果のみ Firestore**、**画像は端末内 IndexedDB** に保存
- 画像処理はすべてブラウザ内で実行（サーバー・外部 API へ送信しない）
- Firebase Spark プラン（無料・クレジットカード不要）で運用可能

---

## 主な機能

| 機能 | 内容 |
| --- | --- |
| 4 ステップ解析 | ① 撮影情報 → ② 画像表示 → ③ 領域選択 → ④ 解析実行 |
| 領域選択 | 矩形・円形に対応。ドラッグで作成、移動・リサイズ・ズーム、自動検出 |
| 画像形式 | jpg / jpeg / png / heic（スマホのカメラ撮影にも対応） |
| 色指標 | RGB / HSV（色相は円周平均）/ Lab（D65, 2°） |
| 評価指標 | Red Index・赤色面積率・色ムラ指数・果肉色スコア（0〜100、5 段階） |
| カラー補正 | ホワイトバランス補正（グレーワールド法）ON/OFF・補正前後の比較表示 |
| ダッシュボード | 登録解析数 / 品種数 / 個体数 / 平均スコア / 最近の解析 |
| 解析履歴 | 品種名・個体ID・測定日で検索、新しい順 / 古い順 / スコア順ソート、ページング |
| 品種比較 | 品種平均果肉色スコアの棒グラフとサマリ表 |
| グラフ | 時系列推移 / 品種比較 / スコア分布ヒストグラム |
| 削除 | 個別削除・一括削除（確認ダイアログ必須） |
| エクスポート | CSV（UTF-8 BOM）/ Excel（指標定義シート付き） |
| オフライン | Service Worker によるアプリシェル、Firestore 永続キャッシュ |

---

## 技術構成

| 領域 | 技術 |
| --- | --- |
| Frontend | React 18 + TypeScript + Vite 5 |
| UI | Tailwind CSS（モバイル優先・完全レスポンシブ） |
| Database | Firebase **Firestore のみ**（`firebase` v13 Web SDK / npm） |
| Local Storage | IndexedDB `berryscan_local`（画像専用） |
| PWA | manifest.json + Service Worker（vite-plugin-pwa / Workbox） |
| Hosting | Vercel |
| グラフ | 依存を増やさない軽量 SVG チャート（自作） |

### Firebase の利用範囲

| サービス | 利用 |
| --- | --- |
| Firestore | **使用する**（`analysis_records` のみ） |
| Firebase Storage | 使用しない |
| Firebase Authentication | 使用しない |
| Google Analytics | 使用しない |

---

## クイックスタート

```bash
npm ci
cp .env.example .env.local   # Firebase の設定値を入力（空でもローカルモードで動作）
npm run dev                  # http://localhost:5173
npm run build                # 本番ビルド
npm run preview              # PWA 確認
```

---

## 環境変数（`.env.local`）

Firebase コンソール → プロジェクトの設定 → マイアプリ（Web）で確認できます。
**値はソースコードへ直接書かず、必ず環境変数で管理してください。**

```dotenv
VITE_FIREBASE_API_KEY=AIza...
VITE_FIREBASE_AUTH_DOMAIN=berryscan-5204b.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=berryscan-5204b
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789012
VITE_FIREBASE_APP_ID=1:123456789012:web:abcdef
VITE_FIREBASE_MEASUREMENT_ID=G-XXXXXXX
```

`API_KEY` / `PROJECT_ID` / `APP_ID` が揃ったときのみ Firestore へ接続します。
未設定の場合は IndexedDB ローカルモードで全機能が動作します（`MEASUREMENT_ID` は Analytics 未使用のため参照のみ）。

---

## Firebase 設定手順

1. [Firebase コンソール](https://console.firebase.google.com/) でプロジェクト `berryscan-5204b` を開く。
2. **Firestore Database** を作成（Native mode）。
3. プロジェクト設定 → マイアプリ → Web アプリを追加し、設定値を `.env.local` に貼り付ける。
4. セキュリティルールを反映する。

```bash
npm i -g firebase-tools
firebase login
firebase deploy --only firestore:rules   # firestore.rules を反映
```

コンソールの「ルール」タブに貼り付けて公開しても同じです。

---

## Firestore 接続手順

- コレクション: **`analysis_records`**
- 初回起動時に `repository.ensureCollection()` が実行され、コレクションが空の場合は
  `_bootstrap` マーカードキュメントを冪等に作成します（一覧・集計・出力からは除外）。
- 接続設定は `src/lib/firebase.ts`。`persistentLocalCache` を有効化しているため、
  オフラインでも読み書きでき、復帰後に自動同期されます。

### 保存項目（analysis_records）

`id` / `createdAt` / `varietyName` / `plantId` / `fruitNo` / `measurementDate` /
`cultivationGroup` / `comment` / `rMean` / `gMean` / `bMean` / `hMean` / `sMean` / `vMean` /
`lValue` / `aValue` / `bValue` / `redIndex` / `redRatio` / `colorVariance` / `colorScore` /
`deviceType` / `captureDateTime` / `lightingCondition`

画像（Blob・URL）は保存しません。ドキュメント ID は UUID、`id` フィールドにも同じ値を保持します。

### 書き込み・取得

| 操作 | 実装 | API |
| --- | --- | --- |
| 追加 | `repository.create()` | `setDoc` |
| 更新 | `repository.update()` | `updateDoc` |
| 個別削除 | `repository.remove()` | `deleteDoc` |
| 一括削除 | `repository.removeMany()` | `writeBatch`（400 件ずつ） |
| 一覧取得 | `repository.page()` | `getDocs` + `orderBy` + `startAfter`（24 件） |
| 件数 | `repository.count()` | `getCountFromServer`（集計 1 回） |

### セキュリティルール

```javascript
match /analysis_records/_bootstrap { allow read, write: if true; }
match /analysis_records/{recordId} {
  allow read: if true;
  allow create: if request.resource.data.createdAt is string
                && request.resource.data.colorScore is number;
  allow update: if request.resource.data.createdAt == resource.data.createdAt;
  allow delete: if true;
}
```

ログインなし運用のため読み書きを許可しています。公開範囲を限定する場合は
Firebase App Check / Authentication の導入を推奨します。

---

## IndexedDB（`berryscan_local`）

画像専用のローカル DB です。Firestore へは同期しません。

### `local_images`

| フィールド | 型 | 内容 |
| --- | --- | --- |
| `id` | string | 解析 ID（= Firestore ドキュメント ID） |
| `createdAt` | string | 保存日時 |
| `imageBlob` | Blob | 解析画像（長辺 1400px に縮小した JPEG） |
| `imageName` | string | 元ファイル名 |
| `thumbnailBlob` | Blob | 選択領域を切り出したサムネイル |

### `analysis_cache`

| フィールド | 型 | 内容 |
| --- | --- | --- |
| `id` | string | 解析 ID |
| `linkedImageId` | string | `local_images.id` |
| `colorScore` | number | 果肉色スコア |
| `redIndex` | number | Red Index |
| `aValue` | number | Lab a* |
| `createdAt` | string | 保存日時 |

---

## 画面構成

| 画面 | 内容 |
| --- | --- |
| ホーム | 登録解析数・品種数・個体数・平均スコア、最近の解析、品種別平均 |
| 新規解析 | 品種名 / 個体ID / 果実番号 / 測定日 / 栽培区分 / コメント / 撮影条件（自然光・LED・蛍光灯・その他） |
| 解析履歴 | 検索（品種名・個体ID・測定日）、ソート、一括削除、CSV / Excel |
| 結果詳細 | 解析画像・選択領域・RGB / HSV / Lab・各指標・スコア、編集・削除 |
| 品種比較 | 品種平均果肉色スコアの棒グラフ + サマリ表 |
| 分析 | 時系列推移・品種比較・スコア分布ヒストグラム |
| 設定 | 保存先、解析パラメータ、PWA、エクスポート |

---

## 解析アルゴリズム

### 前処理

1. HEIC はブラウザ内で JPEG に変換（`heic2any`）
2. EXIF の向きを反映してデコード
3. 長辺 1400px に縮小（解析用）

### 色指標

| 指標 | 算出 |
| --- | --- |
| RGB 平均 | 領域内の単純平均 |
| HSV 平均 | S/V は平均、H は彩度重み付き円周平均 |
| Lab | sRGB → XYZ(D65) → CIELAB（2°） |
| Red Index | `(R − G) / (R + G)` |
| 赤色面積率 | `a* ≥ しきい値`（既定 20）の画素割合（%） |
| 色ムラ指数 | 領域内 `a*` の標準偏差 |
| 果肉色スコア | `0.45×norm(a*) + 0.30×norm(RI) + 0.25×norm(面積率)` |

`norm(a*) = (a* − 10) / 38`、`norm(RI) = (RI − 0.10) / 0.50`、`norm(面積率) = 面積率 / 85`（0〜1 にクリップ）

### 色階級

| スコア | 階級 |
| --- | --- |
| 80–100 | 濃赤 |
| 60–79 | 赤 |
| 40–59 | 中間 |
| 20–39 | 淡赤 |
| 0–19 | 白色傾向 |

### ホワイトバランス補正

グレーワールド法。領域内の平均 RGB からチャンネルゲインを算出（0.6〜1.6 にクランプ）し、
各画素へ適用してから指標を再計算します。ON/OFF 切替と補正前後の比較表示に対応。

### 自動検出

長辺 320px に縮小 → HSV 赤マスク（H ≤ 45° または ≥ 312°、S ≥ 0.24）→
最大連結成分の外接矩形から矩形 / 円形の初期領域を推定します。
検出できない場合は画像中央にフォールバックします。

---

## PWA

- `public/manifest.json`（名前・アイコン 3 種・スクリーンショット・ショートカット）
- Service Worker（`vite-plugin-pwa` / `generateSW`、`registerType: 'autoUpdate'`）
- アプリシェルをプリキャッシュし、オフライン起動に対応
- Android Chrome: インストールプロンプト / iPhone Safari: 共有 → ホーム画面に追加

---

## Vercel デプロイ手順

1. GitHub に push します（`.gitignore` で `node_modules` / `dist` / `.env.local` を除外済み）。
2. Vercel → **New Project** → リポジトリを選択（Framework: Vite を自動検出）。
3. **Environment Variables** に `VITE_FIREBASE_*` の 6 項目を登録。
4. Deploy。`vercel.json` に SPA リワイトとキャッシュヘッダーを定義済みです。

Firestore ルールは Vercel では管理されないため、Firebase 側で別途デプロイしてください。

---

## GitHub 公開可能な構成

```
src/
├─ lib/
│  ├─ firebase.ts     # Firebase 初期化（Firestore のみ・環境変数）
│  ├─ repository.ts   # Firestore 追加/更新/削除/一覧 + ページング + 未同期キュー
│  ├─ db.ts           # IndexedDB berryscan_local（local_images / analysis_cache）
│  ├─ analyze.ts      # 領域解析・スコア・自動検出・WB 補正
│  ├─ color.ts        # 色空間変換
│  ├─ image.ts        # HEIC 変換・回転・サムネイル・EXIF 撮影日時
│  ├─ export.ts       # CSV / Excel
│  ├─ stats.ts        # 検索・集計・整形
│  ├─ settings.ts     # 端末設定
│  └─ pwa.ts          # Service Worker 登録・インストール・オンライン状態
├─ components/        # Layout / RegionEditor / charts / ui / ScoreRing
├─ pages/             # Home / NewAnalysis / Records / RecordDetail / Varieties / Analytics / Settings
└─ state/AppContext.tsx
firestore.rules        # セキュリティルール
firebase.json          # Firebase CLI 設定
firestore.indexes.json # 複合インデックス（現状なし）
.github/workflows/ci.yml
```

---

## エラーハンドリング

| 状況 | 挙動 |
| --- | --- |
| 画像解析失敗 | 領域が小さい / 有効画素なし を個別メッセージで表示し、領域の再設定を促す |
| HEIC 変換失敗 | iPhone の設定変更または JPEG 保存を案内 |
| Firestore 保存失敗 | 端末内に保存し「未同期」として保持。設定画面から再送可能（データを失わない） |
| IndexedDB 保存失敗 | 空き容量の確認を促すメッセージを表示 |
| 読み込み失敗 | 端末内キャッシュへフォールバックして表示 |

---

## 検証済み

- `npx tsc --noEmit` / `npm run build` 成功
- Firestore エミュレータ（`firestore.rules` 適用）で追加・更新・一覧・削除・一括削除・ルール検証
- ヘッドレス Chrome で画像アップロード → 領域選択 → 解析 → 保存 → 履歴 → 編集 → 削除を確認
- CSV / Excel 出力、PWA 登録、オフライン起動

**未検証**: 実プロジェクト `berryscan-5204b` への接続（API キー等の実値が開発環境にないため）。

---

## 制約・注意

- 認証なし運用のため Firestore ルールは公開読み書きです。公開範囲を限定する場合は App Check / Authentication を導入してください。
- 画像は端末内のみに保存されるため、別端末では過去の画像は表示されません（数値は Firestore から復元）。
- 色指標は照明・露出・台紙の影響を受けます。同一撮影条件での比較を前提としてください。
- Firestore 無料枠には読み書き上限があります。本アプリはページングとキャッシュで読み取りを削減しています。
