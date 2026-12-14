# しくん道場

オリジナル問題をブラウザで時間を計って解き，自己採点する演習サイト。解かずに解答・解説だけを読むこともできる。問題はシリーズ（例：セキュリティシナリオ＝情報処理安全確保支援士試験 午後（科目B）形式）ごとにまとめる。
サーバを持たない静的サイト（Astro + Preact）で，提出した記録（解答と得点）はブラウザの IndexedDB に保存する。解いている途中の解答は保存しない。

## 使い方

```sh
npm install
npm run dev        # 開発サーバ http://localhost:4321/
npm run build      # dist/ に静的サイトを出力（問題データの検証で誤りがあれば止まる）
npm run validate   # 問題データだけを検証
npm test           # Vitest（採点計算・データ検証・書き出し）
npm run e2e        # Playwright（iPhoneの画面幅とPCで 一覧→演習→提出→採点→履歴）
```

Node 22.23.4 以上（Astro 7 の要件）。`npm run e2e` は Playwright のブラウザが要る（`npx playwright install chromium`）。

## 問題の追加

問題ファイルの書き方は **[docs/FORMAT.md](docs/FORMAT.md)**（作成者向けの仕様。設問の型，配点と採点基準，図の描き方，問題の水準）。
1問＝1フォルダで，フォルダを足すだけでホームの一覧に出る。シリーズのフォルダ名はそのままURLになる（`/scenario/01/q1/`）。

```
content/
  pages/scoring.mdx       # 採点基準・配点の方針（/scoring/ に出す）
  series/
    scenario/             # シリーズ（英小文字・数字・ハイフン。history，r，scoring は使えない）
      series.yaml         # title, lead（一覧の説明）, order（ホームでの並び順）
      01/
        round.yaml        # round: 1, title: 第1回, publishedAt
        q1/
          meta.yaml       # id, round, number, title, lead, tags, timeLimit, totalPoints, intent
          body.mdx        # 問題文
          questions.yaml  # 設問・配点・解答例・採点基準（scoring）・解説
          commentary.mdx  # 全体の解説（出題趣旨・全体の流れ・学習のポイント）
          figures/*.svg   # 図と解説図
```

新しいシリーズを始めるときは `content/series/<名前>/series.yaml` を作り，その下に `01/round.yaml` と `01/q1/` を置く。

各問のページは3つ。

| URL | 内容 |
| --- | --- |
| `/scenario/01/q1/` | 演習（問題文と解答欄，タイマー） |
| `/scenario/01/q1/answer/` | 解答・解説（採点しなくても見られる。解答例・別解・採点の要点・○△×の基準・よくある誤答・解説・全体の解説・配点表） |
| `/scenario/01/q1/result/` | 自己採点（上と同じ内容に「自分の解答」と ○△× を並べる） |

配点表は `questions.yaml` からサイトが作る（作成者のツールが出す `scoring.mdx` は置かなくてよい）。

### ビルド時の検証（誤りはビルドエラー）

`npm run validate`（ビルドでも自動）。作成者向けには `python3 tools/check.py --all`（Python と PyYAML だけで動く）。

- 下線・空欄・図・表の番号が1から（空欄はaから，出てくる順に）並んでいるか。同じ空欄を2か所に置くのは可
- 設問の id（`1-1`）と label（`設問1(1)`）が合っていて，番号がずれていないか
- `refs` が本文にある下線・空欄・図・表を指しているか，本文の空欄がすべて答えさせられているか（`blanks` か `refs: [blank-a]`）
- 配点の合計が `totalPoints` と同じか，空欄の配点の合計・順不同の `pointsEach × 個数` が設問の配点と同じか
- 記述式に `lines` と `keyPoints` があるか，`partialPoints` が配点より小さいか
- `meta.yaml` の `id`・`round`・`number` がフォルダと合っているか，`commentary.mdx` があるか
- 図のファイルがあるか（解説図も），選択式の答えが選択肢にあるか
- 読点「、」が混ざっていないか（「，」に統一）

## 公開（Vercel）

1. Vercel で「Add New → Project」から GitHub の `sikun-lab-doujyou` を選ぶ。
2. Framework Preset は Astro（`vercel.json` で指定済み）。ビルドコマンド `npm run build`，出力 `dist` のまま「Deploy」。
3. 以後は main に push するたびに本番，pull request ごとにプレビューが作られる。

環境変数は要らない（共有リンクのプレビュー画像の絶対URLには Vercel の本番URLを自動で使う。独自ドメインにしたら `SITE_URL=https://…` を設定する）。シリーズ導入前のURL（`/r/01/q1/`）は `vercel.json` で `/scenario/01/q1/` へ転送する。`.github/workflows/ci.yml` は push のたびにテストとビルドを通すだけで，公開はしない。

## 要件との対応

優先度Aはすべて実装済み。Bは L-3（テーマ絞り込み），P-5（図の拡大・番号リンク），T-3（残り10分で藍），H-3（復習モード），H-4（タグ別の得点率），印刷用スタイルを実装。

P-6（本文へのマーカー）も実装（保存はしない）。

未実装：ダークモード，Service Worker によるオフライン対応（マニフェストのみ）。

## 題字とアイコン

題字の元画像は `brand/logo-source.png`（横書き），アイコンの元画像は `brand/icon-source.png`（正方形・払い入り）。`python3 scripts/make-brand.py`（要 numpy・pillow）で，透過の題字 `public/logo.webp` と，題字を紙色の正方形に置いたアイコン一式（`icon-192.png`，`icon-512.png`，`icon-maskable-512.png`，`apple-touch-icon.png`，`favicon.png`），共有リンクのプレビュー画像 `og.png` を作り直す。

### 設計上の判断

- 問題と解答をテキストで共有：採点画面に「問題と自分の解答を共有」，解答・解説ページに「問題と解答例を共有」。問題文（下線・空欄は文字に，図はSVGのソース，ログ・表はそのまま），設問，（自分の解答と自己採点），解答例・別解・採点基準・解説を1つの Markdown にまとめる（`src/lib/shareText.ts`）。コピー・.md ファイル保存・（スマホなら）ほかのアプリへ送る。AIに貼り付けて質問するときなどに使う。
- マーカー：演習画面の問題文で文字を選ぶと「マーカー」の帯が出る。引いた所をタップすると「消す／全部消す」，選び直して「消す」もできる（`src/components/practice/marker.ts`）。図の中の文字と下線の番号には引かない。解答と同じく保存はしない。

- 共有：演習画面・解答・解説・採点画面に「共有」ボタン。スマホなど共有シートがある端末ではそれを開き，ない端末では「リンクをコピー／Xでポスト／LINEで送る」を出す。共有するのは問題のURL（記録は端末の中だけにあるので，採点画面からは「問題名と得点」の文に問題のURLを付ける）。リンクのプレビュー用に OGP（`public/og.png` は `scripts/make-brand.py` で作る）。

- 途中の解答は保存しない。提出したときに，解答・所要時間・得点を1件の記録として保存する。入力があるのにページを閉じようとするとブラウザが確認を出す。以前の版で保存された「途中」の記録は一覧・履歴・書き出しに出さない。
- タイマーは最初の入力か「開始」で動き出し，「一時停止」で止められる。
- 時間切れ後に入力した小問を記録し，採点画面に「時間外の解答あり（設問…）」と出す。
- 採点の色は 緑＝よい／黄＝ふつう／赤＝だめ（要件定義の「朱は採点だけ」から変更）。○△× はそれぞれ緑・黄・赤。得点率（100点満点換算・最高点・テーマ別）は60以上で緑，45以上60未満で黄，45未満で赤（境目は `src/lib/attempt.ts` の `LEVEL_GOOD` と `LEVEL_FAIR`）。黄は紙の背景で読めるよう濃いからし色（#8A6D00）にしている。
- 採点の単位：ふつうは設問1つで1つ。空欄が複数ある設問は空欄ごと，順不同の設問は1つずつ採点する（`src/lib/schema.ts` の `partsOf`）。設問の印は，全部○なら○，全部×なら×，それ以外は△。
- 採点：要点のチェックで ○（全部）／△（一部）／×（なし）を自動で選び，手で変えられる。順不同の1つ分は要点のどれか1つで○。△の点は `scoring.partialPoints`（なければ配点の半分を切り捨て）。字句・短答・選択は解答例か別解（`accept`）と一致すれば○，違えば×を自動で付ける（全角半角・大文字小文字・空白の違いは無視。同じ意味なら手で○に変えられる）。未入力は×。
- 復習モードの制限時間は，対象小問の配点に比例させる。
- 記録の問題idは `scenario/01/q1` の形。シリーズ導入前の記録（`01/q1`）は読み込むときに `scenario/` を付けて読み替える（ブラウザ内の記録・書き出したJSONとも）。
- 演習画面のヘッダーと解答欄は別の島で，状態を signal で共有している。島の hydrate はサーバーで作ったHTMLと同じ「読み込み前」の状態で描き，表示のあとで実際の状態を反映する（`useHydrated`）。先に読み込みが終わっていると，hydrate 時に入力欄の disabled が外れずに残ることがあったため。
- Webフォント（Noto）は端末に明朝・ゴシックが無いときだけ，表示した文字の範囲だけ読み込まれる（unicode-range）。ログの英数字は JetBrains Mono を 5/6 に縮めて和文のちょうど半分の幅にし，空白でそろえた桁がずれないようにしている。
