# しくん道場

オリジナル問題をブラウザで時間を計って解き，自己採点する演習サイト。問題はシリーズ（例：セキュリティシナリオ＝情報処理安全確保支援士試験 午後（科目B）形式）ごとにまとめる。
サーバを持たない静的サイト（Astro + Preact）で，記録はブラウザの IndexedDB に保存する。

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

1問＝1フォルダ。フォルダを足すだけでホームの一覧に出る。シリーズのフォルダ名はそのままURLになる（`/scenario/01/q1/`）。

```
content/series/
  scenario/               # シリーズ（英小文字・数字・ハイフン。history と r は使えない）
    series.yaml           # title, lead（一覧の説明）, order（ホームでの並び順）
    01/
      round.yaml          # number: 1, title: 第1回, publishedAt
      q1/
        meta.yaml         # number, title, tags, minutes, totalPoints, intent（出題趣旨）, overview（全体の解説）
        body.mdx          # 問題文
        questions.yaml    # 設問・解答例・採点の要点・解説（id は "r01-q1" の形）
        figures/*.svg     # 図と解説図
```

新しいシリーズを始めるときは `content/series/<名前>/series.yaml` を作り，その下に `01/round.yaml` と `01/q1/` を置く。

### body.mdx の部品

| 書き方 | 表示 |
| --- | --- |
| `## 〔調査〕` | 小見出し |
| `<U n="1">FS1の電源は切らなかった</U>` | 下線①。タップで対応する設問へ |
| `<Blank id="a" />` | 空欄［　a　］。タップで対応する設問へ |
| `<Figure n="1" src="fig1.svg" title="…" />` | 図1（タップで拡大） |
| `<Log n="2" title="…">` ＋ コードブロック ＋ `</Log>` | 図2のログ（等幅・折り返しなし） |
| `<Note>注記 …</Note>` | 注記 |
| `<TableTitle n="1">…</TableTitle>` ＋ Markdownの表 | 表1 |

- 問題文の冒頭「問1　〜に関する次の記述を読んで，設問に答えよ。」は `meta.yaml` の `title` から自動で付く。
- ログの中身は ```` ```text ```` のコードブロックで書く（空行で `<Log>` と離す）。和文は英数字2字分の幅として空白で桁をそろえる。
- 図の番号は `Figure` と `Log` の通し番号。

### questions.yaml

`type` は `word`（字句）／`text`（記述，`lines` で行数）／`choice`（`choices` に ア〜エ）／`blanks`（`blanks` に空欄ごとの答え。`lines` があれば記述，`type: short` で短答）／`short`（項番・日時など）。
順不同は `unordered: 2` として `answer` を配列にする。`refs` には `u1`（下線①），`blank-c`，`fig3`，`table1` を書く。解説図は `explanationFigure: commentary.svg`。

### ビルド時の検証（誤りはビルドエラー）

- 下線・空欄・図・表の番号が1から（空欄はaから）順に並んでいるか
- 設問の id（`1-1`）と label（`設問1(1)`）が合っていて，番号がずれていないか
- `refs` が本文にある下線・空欄・図・表を指しているか，本文の空欄がすべて答えさせられているか
- 配点の合計が `meta.yaml` の `totalPoints` と同じか
- 図のファイルがあるか，選択式の答えが選択肢にあるか
- 読点「、」が混ざっていないか（「，」に統一）
- シリーズのフォルダ名と `series.yaml`，回のフォルダ名（01, 02 …）と `round.yaml`

## 公開（Vercel）

1. Vercel で「Add New → Project」から GitHub の `sikun-lab-doujyou` を選ぶ。
2. Framework Preset は Astro（`vercel.json` で指定済み）。ビルドコマンド `npm run build`，出力 `dist` のまま「Deploy」。
3. 以後は main に push するたびに本番，pull request ごとにプレビューが作られる。

環境変数は要らない。シリーズ導入前のURL（`/r/01/q1/`）は `vercel.json` で `/scenario/01/q1/` へ転送する。`.github/workflows/ci.yml` は push のたびにテストとビルドを通すだけで，公開はしない。

## 要件との対応

優先度Aはすべて実装済み。Bは L-3（タグ絞り込み），P-5（図の拡大・番号リンク），T-3（残り10分で藍），H-3（復習モード），H-4（タグ別の得点率），印刷用スタイルを実装。

未実装：P-6（本文へのマーカー，優先度C），ダークモード，Service Worker によるオフライン対応（マニフェストのみ）。

## 題字とアイコン

題字の元画像は `brand/logo-source.png`（下に払いのある題字），アイコンの元画像は `brand/icon-source.png`（横書きの題字）。`python3 scripts/make-brand.py`（要 numpy・pillow・scipy）で，透過の題字 `public/logo.webp` と，横書きの題字から「道」の字を切り出したアイコン一式（`icon-192.png`，`icon-512.png`，`icon-maskable-512.png`，`apple-touch-icon.png`，`favicon.png`）を作り直す。

### 設計上の判断

- タイマーは最初の入力か「開始」で動き出す。ページを離れると一時停止し，戻ったら「再開」を押す。計測中のままタブが落ちた場合は，5秒ごとに保存している生存時刻までを経過時間に数える。
- 時間切れ後に入力した小問を記録し，採点画面に「時間外の解答あり（設問…）」と出す。
- 採点の色は 緑＝よい／黄＝ふつう／赤＝だめ（要件定義の「朱は採点だけ」から変更）。○△× はそれぞれ緑・黄・赤。得点率（100点満点換算・最高点・テーマ別）は60以上で緑，45以上60未満で黄，45未満で赤（境目は `src/lib/attempt.ts` の `LEVEL_GOOD` と `LEVEL_FAIR`）。黄は紙の背景で読めるよう濃いからし色（#8A6D00）にしている。
- 採点：要点のチェックで ○（全部）／△（一部）／×（なし）を自動で選び，手で変えられる。△の初期値は配点の半分（0.5点刻みで変更可）。選択式と，字句・短答の完全一致（全角半角・空白の違いは無視）は提出時に自動で印を付ける。未入力は×。
- 復習モードの制限時間は，対象小問の配点に比例させる。
- 記録の問題idは `scenario/01/q1` の形。シリーズ導入前の記録（`01/q1`）は読み込むときに `scenario/` を付けて読み替える（ブラウザ内の記録・書き出したJSONとも）。
- 演習画面のヘッダーと解答欄は別の島で，状態を signal で共有している。島の hydrate はサーバーで作ったHTMLと同じ「読み込み前」の状態で描き，表示のあとで実際の状態を反映する（`useHydrated`）。先に読み込みが終わっていると，hydrate 時に入力欄の disabled が外れずに残ることがあったため。
- Webフォント（Noto）は端末に明朝・ゴシックが無いときだけ，表示した文字の範囲だけ読み込まれる（unicode-range）。ログの英数字は JetBrains Mono を 5/6 に縮めて和文のちょうど半分の幅にし，空白でそろえた桁がずれないようにしている。
