# BerryScan v1.1.0 — イチゴ果肉色アナライザー

果実断面画像から **果実全体・果皮・果肉・中心部・ヘタ** を自動抽出し、解析対象を選ぶだけで果肉色を定量評価する PWA です。v1.1.0 では従来の矩形／円形選択を廃止し、OpenCV.js と同等の画像処理パイプラインによるマスクベースの解析へ移行しました。

- React 18 + TypeScript + Vite 5 + Tailwind CSS
- Firebase Firestore（`analysis_records` のみ）＋ IndexedDB（画像・マスク）
- PWA（Android Chrome / iPhone Safari）、Vercel デプロイ対応
- 画像はブラウザ内で処理し、クラウドへ送信しません

---

## v1.1.0 の変更点

| 項目 | v1.0.0 | v1.1.0 |
| --- | --- | --- |
| 領域指定 | 矩形 / 円形 / 自動矩形 / 自動円形 | **果実全体・果皮・果肉・中心部・ヘタの自動抽出**（図形は描かない） |
| 解析対象の選択 | 図形 | ラジオボタン（6区分） |
| プレビュー | 図形枠 | 対象＝カラー、非対象＝グレー60% |
| 認識精度 | 検出信頼度（0–1） | **0–100% 表示**（充実度・Otsu 分離度・画面端接触・面積妥当性） |
| 手動修正 | 領域の移動・リサイズ | 追加／削除／ポリゴン／自由描画／消しゴム・ブラシ5段階・Undo/Redo・50–800% ズーム |
| 保存 | 画像・サムネイル | ＋認識輪郭・解析対象マスク・編集履歴 |
| 比較 | 品種・時系列 | ＋同一画像の区分別比較（棒・折れ線・ヒートマップ） |
| Firestore | 24項目 | ＋`analysisMode` `confidenceScore` `maskArea` `manualCorrection` `peelRatio` `coreRatio` |
| 既存データ | — | v1.0.0 レコードを非破壊で読み込み（既定値補完） |

---

## 自動セグメンテーション

1. 画像読込（長辺 560px に縮小して処理）
2. ノイズ除去 — Gaussian Blur 5×5（分離畳み込み）
3. 背景除去 — Otsu 法による二値化（画像外周の輝度から前景極性を判定）
4. 輪郭抽出 — `findContours` 相当（OpenCV.js 利用時は `cv.findContours`）
5. 最大輪郭取得 — 最大連結成分を果実本体として採用
6. Convex Hull — 輪郭を凸包で平滑化
7. マスク生成 — 凸包を充填し、距離変換で果実内部の境界距離を算出

**セグメント定義**

- ヘタ：果実近傍の緑色画素（HSV H 65–180 / S ≥ 0.13）
- 果実全体：果実マスク
- 果皮：境界距離 ≤ 果皮比率 × 最大距離（初期値 15%、5–25% で変更可）
- 中心部：重心・二次モーメントから推定した楕円（面積比 初期値 10%、5–25% で変更可）
- 果肉：**果実全体 − 果皮 − 中心部**
- ヘタを含む全体：果実 ∪ ヘタ

OpenCV.js は `public/opencv/opencv.js` に同梱し、アイドル時に遅延読込します。初期化済みの場合は輪郭抽出に使用し、未初期化・読込失敗時は同等の純 JavaScript 実装で解析を継続します（UI を止めないため）。Service Worker では OpenCV.js を precache 対象外とし、Runtime Cache（CacheFirst）に保存します。

### 品質管理

- 解析対象面積が画像全体の **5% 未満**／**95% 以上** → 警告表示
- 認識精度 45% 未満 → 手動修正を促すメッセージ
- 輪郭検出失敗時 → 中央楕円のフォールバック＋手動修正への誘導

---

## 解析指標

- RGB / HSV / Lab 平均
- Red Index = (R − G) / (R + G)
- 赤色面積率 = a* ≥ しきい値（既定 20）の画素割合
- 色ムラ指数 = a* の標準偏差
- 果肉色スコア = 0.45·norm(a*) + 0.30·norm(RedIndex) + 0.25·norm(赤色面積率)
  - `norm(a*) = (a* − 10) / 38`、`norm(RI) = (RI − 0.10) / 0.50`、`norm(面積率) = 面積率 / 85`
- 階級：80+ 濃赤 / 60–79 赤 / 40–59 中間 / 20–39 淡赤 / <20 白色傾向
- ホワイトバランス：グレーワールド法（ゲイン 0.6–1.6、ON/OFF）

背景はマスクで除去済みのため、v1.1.0 では「背景除外」オプションは使用しません（設定画面の表示は v1.0 互換のため残置）。

---

## セットアップ

```bash
npm install
cp .env.example .env.local   # Firebase の値を入力
npm run dev                  # http://localhost:5173
```

`.env.local`（Git 管理外）に 6 項目を設定します。

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=
```

値が未設定の場合は **ローカルモード**（Firestore へ送信せず端末内に保存）で動作します。

### Firestore

- プロジェクト：`berryscan-5204b`、コレクション：`analysis_records` のみ
- 初回起動時に `_bootstrap` マーカーを冪等作成（一覧・集計から除外）
- Storage / Authentication / Analytics は使用しません

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

`analysis_records` のフィールド（24 + 追加6）

| フィールド | 型 | 内容 |
| --- | --- | --- |
| `id` `createdAt` `varietyName` `plantId` `fruitNo` `measurementDate` `cultivationGroup` `comment` | string | 試料情報 |
| `rMean` `gMean` `bMean` `hMean` `sMean` `vMean` `lValue` `aValue` `bValue` `redIndex` `redRatio` `colorVariance` `colorScore` | number | 色指標 |
| `deviceType` `captureDateTime` `lightingCondition` | string | 撮影情報 |
| `analysisMode` | string | `whole` / `fruit` / `peel` / `flesh` / `core` / `custom` |
| `confidenceScore` | number | 自動認識精度 0–100 |
| `maskArea` | number | 解析対象面積（画像全体に対する %） |
| `manualCorrection` | boolean | 手動修正の有無 |
| `peelRatio` | number | 果皮リング厚み（%） |
| `coreRatio` | number | 中心部径（面積比 %） |

### IndexedDB（`berryscan_local`, version 2）

| ストア | 内容 |
| --- | --- |
| `local_images` | 元画像・サムネイル（v1.0 から継続） |
| `analysis_cache` | スコア索引（`analysisMode` を追加） |
| `analysis_masks` | **v1.1.0 追加**：解析対象マスク（PNG）・認識輪郭（正規化座標）・編集履歴・区分別スコア |

DB version 1 → 2 はストア追加のみで、既存レコードは変更しません。

### マイグレーション

- v1.0.0 レコードは読み込み時に `withV110Defaults()` で補完（`analysisMode='fruit'`、`confidenceScore=0`、`maskArea=0`、`manualCorrection=false`、`peelRatio=15`、`coreRatio=10`）
- 端末内の旧レコードは初回起動時に一度だけ書き戻し（`berryscan:migration:v110` フラグ）
- Firestore 側は読み取り時に補完するため、既存ドキュメントの書き換えは不要
- 記録詳細では旧形式であることを明示

---

## 画面

1. **ホーム** — 登録解析数・品種数・個体数・平均スコア・最近の解析
2. **新規解析** — 試料情報 → 自動認識 → 解析対象／手動修正 → 解析結果・区分別比較
3. **解析履歴** — 検索・解析対象フィルタ・並び替え・24件ページング・一括削除・CSV/Excel
4. **品種比較** — 品種別平均・分布
5. **分析** — 時系列・区分別比較（棒／折れ線／ヒートマップ）・品種×区分ヒートマップ
6. **設定** — しきい値・補正・保存容量・PWA

### 手動修正モード

- ツール：領域追加 / 領域削除（連結領域） / ポリゴン / 自由描画 / 消しゴム / 移動
- ブラシ：5 / 10 / 20 / 50 / 100 px
- Undo / Redo（最大24操作）
- ズーム：50 / 100 / 200 / 400 / 800%（ボタン＋ピンチ）
- 1本指描画・2本指ズーム・ドラッグ移動（`touch-action: none`）
- 修正内容は解析対象マスクと編集履歴として IndexedDB に保存

---

## 検証（このビルドで実施）

- `npx tsc --noEmit` / `npm run build` 成功
- ヘッドレス Chrome による E2E（ローカルモード）
  - 画像選択 → 自動認識（認識精度 100%、果実面積 42.6%、方式 Canvas）→ 解析対象「果肉のみ」→ 手動修正（描画・Undo・Redo）→ 解析 → 保存 → 詳細表示
  - 保存値：`analysisMode=flesh` / `confidenceScore=100` / `maskArea=28.55` / `manualCorrection=true` / `peelRatio=15` / `coreRatio=10`
  - IndexedDB：`analysis_masks` に1件保存、`local_images` / `analysis_cache` / `analysis_masks` の3ストアを確認
  - 区分別比較（全体・果実・果皮・果肉・中心）のスコア・a*・RI・赤色率・色ムラを表示
  - コンソール／ページエラー 0 件
- v1.0.0 レコードの既定値補完を単体テストで確認（`withV110Defaults`）。ブラウザでの旧レコード詳細表示は、このサンドボックスのヘッドレス描画がタイムアウトしたため未確認

未検証：実 Firebase プロジェクトへの接続（API キー未設定）、実機 iOS/Android でのピンチ操作、OpenCV.js 初期化後の cv パス（このサンドボックスでは初期化が完了しないため JS 実装で検証）。

---

## デプロイ（Vercel）

```bash
npm run build
vercel --prod
```

Vercel の Environment Variables に `VITE_FIREBASE_*` 6 項目を登録してください。`vercel.json` に SPA リライト設定済みです。

## 構成

```
src/
  lib/
    segment.ts    自動セグメンテーション（OpenCV.js / JS フォールバック）
    analyze.ts    マスクベースの色指標・スコア
    db.ts         IndexedDB（v2: analysis_masks 追加）
    repository.ts Firestore/IndexedDB リポジトリ・マイグレーション
    image.ts      画像読込・回転・マスクサムネイル
    export.ts     CSV（BOM）/ Excel
  components/
    MaskEditor.tsx  プレビュー・手動修正エディタ
    charts.tsx      SVG チャート（棒・折れ線・ヒートマップ）
  pages/           Home / NewAnalysis / Records / RecordDetail / Varieties / Analytics / Settings
public/opencv/opencv.js   OpenCV.js 4.10.0（遅延読込）
```
