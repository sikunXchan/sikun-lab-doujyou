import { expect, test, type Page } from '@playwright/test';

const answerTab = async (page: Page) => {
  const tab = page.locator('[data-tab-button="answer"]');
  if (await tab.isVisible()) await tab.click();
};
const submit = async (page: Page) => {
  await page.getByRole('button', { name: '提出', exact: true }).click();
  await page.getByRole('button', { name: '提出する' }).click();
  await expect(page).toHaveURL(/\/result\/\?attempt=/);
};
/** まだ印のない採点の単位をすべて×にする */
const fillRestWithX = async (page: Page) => {
  const groups = page.locator('.r-marking .marks');
  const n = await groups.count();
  for (let i = 0; i < n; i++) {
    const g = groups.nth(i);
    if ((await g.locator('[aria-pressed="true"]').count()) === 0) await g.getByRole('button', { name: '× 0点' }).click();
  }
};

// 一覧 → 演習 → 提出 → 自己採点 → 履歴 を通す
test('一覧から解いて採点し，履歴に残る', async ({ page, isMobile }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'しくん道場' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /セキュリティシナリオ/ })).toBeVisible();
  const row = page.locator('tbody tr').first();
  await expect(row).toContainText('未着手');
  await row.getByRole('link').first().click();

  await expect(page.locator('.bar-title')).toContainText('問1');
  await expect(page.locator('.lead')).toContainText('ランサムウェア');

  // 本文の下線①をタップすると設問1の解答欄へ移る
  await page.locator('#ref-u1 .u-text').click();
  if (isMobile) await expect(page.locator('[data-tab-button="answer"]')).toHaveAttribute('aria-selected', 'true');
  const a1 = page.locator('#ans-1');
  await expect(a1).toBeVisible();
  await a1.fill('メモリ上に残る攻撃の痕跡を保全するため');
  await expect(page.locator('#q-1 .count')).toContainText('19字');

  // 設問側の「本文の該当箇所へ」で本文に戻る
  await page.locator('#q-1').getByRole('button', { name: '本文の下線1へ' }).click();
  await expect(page.locator('#ref-u1')).toBeInViewport();

  // 字句（別解）・空欄・短答・順不同
  await answerTab(page);
  await page.locator('#ans-2-3').fill('lsass.exe');
  await page.locator('#ans-4-1-d').fill('ｌａｐｓ');
  await page.locator('#ans-4-1-e').fill('445');
  await page.locator('#ans-4-2').fill('11/16 23:26');
  await page.locator('#ans-2-1-1').fill('木村さんは休業中で利用していないと回答している');

  // 途中の解答は保存しない：離れるときに確かめ，再読み込みすると消える
  let asked = false;
  page.once('dialog', (d) => {
    asked = d.type() === 'beforeunload';
    d.accept();
  });
  await page.reload();
  expect(asked).toBe(true);
  await answerTab(page);
  await expect(page.locator('#ans-1')).toHaveValue('');
  await expect(page.locator('#ans-1')).toBeEnabled();

  await page.locator('#ans-1').fill('メモリ上に残る攻撃の痕跡を保全するため');
  await page.locator('#ans-2-3').fill('lsass.exe');
  await page.locator('#ans-4-1-d').fill('ｌａｐｓ');
  await page.locator('#ans-4-1-e').fill('445');
  await page.locator('#ans-4-2').fill('11/16 23:26');
  await page.locator('#ans-2-1-1').fill('木村さんは休業中で利用していないと回答している');
  await expect(page.locator('.timer')).toContainText('残り');
  await submit(page);

  // 字句・短答・空欄は解答例か別解と一致すれば自動で○
  await expect(page.locator('#r-2-3 .r-q-score')).toContainText('2点');
  await expect(page.locator('#r-4-1 .r-q-score')).toContainText('4点');
  await expect(page.locator('#r-4-2 .r-q-score')).toContainText('2点');
  // 未入力の記述は×
  await expect(page.locator('#r-4-4 .r-q-score')).toContainText('0点');
  // 採点基準（△の条件・よくある誤答）が出ている
  await expect(page.locator('#r-1 .r-criteria')).toContainText('△');

  // 要点を一つだけチェックすると△（partialPoints の2点）
  const q1 = page.locator('#r-1');
  await q1.getByText('メモリ上の情報（電源を切ると消える揮発性の情報）に触れている').click();
  await expect(q1.getByRole('button', { name: '△ 部分点 2点' })).toHaveAttribute('aria-pressed', 'true');
  await expect(q1.locator('.r-q-score')).toContainText('2点');
  await q1.getByRole('button', { name: '○ 満点 4点' }).click();
  await expect(q1.locator('.r-q-score')).toContainText('4点');

  // 空欄・順不同は1つずつ採点する
  await expect(page.locator('#r-2-1 .r-part')).toHaveCount(2);
  await expect(page.locator('#r-2-5 .r-part')).toHaveCount(2);

  await fillRestWithX(page);
  // 4 + 2 + 4 + 2 = 12点 → 24.0点
  await expect(page.locator('.r-score-num')).toHaveText('24.0');
  await expect(page.locator('.r-pass')).toContainText('－36.0点');

  // 採点は保存されていて，履歴に出る
  await page.waitForTimeout(400);
  await page.goto('/history/');
  await expect(page.locator('.history-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.history-table')).toContainText('24.0');
  await page.goto('/');
  await expect(page.locator('tbody tr').first()).toContainText('採点済み');
  await expect(page.locator('tbody tr').first()).toContainText('24.0点');
});

test('採点しなくても解答・解説を見られる', async ({ page }) => {
  await page.goto('/');
  await page.locator('tbody tr').first().getByRole('link', { name: /解答・解説/ }).click();
  await expect(page).toHaveURL(/\/scenario\/01\/q1\/answer\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('解答・解説');
  // 解答例・別解・採点基準・解説
  await expect(page.locator('#r-2-3 .r-model')).toContainText('LSASS');
  await expect(page.locator('#r-2-3 .r-accept')).toContainText('lsass.exe');
  await expect(page.locator('#r-1 .r-criteria')).toContainText('よくある誤答');
  await expect(page.locator('#r-2-1 .r-model li')).toHaveCount(2);
  // 全体の解説と配点表
  await page.getByText('出題趣旨と全体の解説').click();
  await expect(page.locator('.commentary')).toContainText('学習のポイント');
  await expect(page.locator('.commentary figure svg')).toBeVisible();
  await page.getByText('配点表', { exact: true }).click();
  await expect(page.locator('.score-table tfoot')).toContainText('50');
  // 記録は増えない
  await page.goto('/history/');
  await expect(page.getByText('まだ記録がありません。')).toBeVisible();
  // 方針のページ
  await page.getByRole('link', { name: '採点基準', exact: true }).click();
  await expect(page.getByRole('heading', { name: '採点基準・配点の方針' })).toBeVisible();
});

test('時間切れ後の入力は「時間外の解答あり」になる', async ({ page }) => {
  await page.clock.install();
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  await page.getByRole('button', { name: '開始' }).click();
  await page.clock.fastForward(76 * 60_000);
  await expect(page.locator('.timer')).toContainText('超過');
  await answerTab(page);
  await page.locator('#ans-1').fill('遅れて書いた');
  await submit(page);
  await expect(page.locator('.r-overtime')).toContainText('時間外の解答あり');
  await expect(page.locator('.r-overtime')).toContainText('設問1');
});

test('×と△の小問だけを解き直す復習モード', async ({ page }) => {
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  await answerTab(page);
  await page.locator('#ans-2-3').fill('LSASS');
  await page.locator('#ans-4-1-d').fill('Windows LAPS');
  await page.locator('#ans-4-1-e').fill('445');
  await page.locator('#ans-4-2').fill('11/16 23:26');
  await submit(page);
  await page.locator('#r-1').getByRole('button', { name: /^○/ }).click();
  await fillRestWithX(page);
  // 15問のうち ○ は 1，2-3，4-1，4-2 の4問
  const link = page.getByRole('link', { name: /×と△の小問だけ解き直す（11問）/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.locator('.answers .notice')).toContainText('復習モード');
  await expect(page.locator('.answers .q')).toHaveCount(11);
  await expect(page.locator('#q-1')).toHaveCount(0);
  await expect(page.locator('#ans-2-4')).toBeEnabled();
});

test('問題を共有できる（共有シートがない端末ではメニュー）', async ({ page }) => {
  await page.goto('/scenario/01/q1/answer/');
  // リンクのプレビュー（OGP）
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /第1回 問1 ランサムウェア/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /og\.png$/);
  const share = page.getByRole('button', { name: 'この問題を共有' });
  await share.click();
  const x = page.getByRole('link', { name: 'Xでポスト' });
  await expect(x).toBeVisible();
  const href = decodeURIComponent((await x.getAttribute('href')) ?? '');
  expect(href).toContain('/scenario/01/q1/');
  expect(href).toContain('第1回 問1「ランサムウェア被害へのインシデント対応」');
  await expect(page.getByRole('link', { name: 'LINEで送る' })).toBeVisible();
  // 外側を押すと閉じる
  await page.getByRole('heading', { level: 1 }).click();
  await expect(x).toHaveCount(0);
});

test('問題と自分の解答をテキストで共有できる', async ({ page, context, isMobile }) => {
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  await answerTab(page);
  await page.locator('#ans-1').fill('メモリ上の痕跡を保全するため');
  await submit(page);

  const btn = page.getByRole('button', { name: '問題と自分の解答を共有' });
  await btn.click();
  await expect(page.getByRole('button', { name: 'テキストをコピー' })).toBeVisible();
  // テキストで保存
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /テキストで保存/ }).click()]);
  expect(download.suggestedFilename()).toBe('shikun-dojo-scenario-01-q1-mine.md');
  const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  expect(text).toContain('# セキュリティシナリオ 第1回 問1「ランサムウェア被害へのインシデント対応」');
  expect(text).toContain('/scenario/01/q1/');
  expect(text).toContain('［下線①：FS1の電源は切らなかった］');
  expect(text).toContain('```svg');
  expect(text).toContain('自分の解答：メモリ上の痕跡を保全するため');
  expect(text).toContain('解答例：LSASS');
  expect(text).toContain('△の条件：');
  // コピー
  if (!isMobile) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await btn.click();
    await page.getByRole('button', { name: 'テキストをコピー' }).click();
    await expect(page.locator('.r-share .share-msg')).toContainText('コピーしました');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('自分の解答：メモリ上の痕跡を保全するため');
  }
  // AIの採点パネルはもうない
  await expect(page.locator('.ai-panel')).toHaveCount(0);
});

test('解答・解説ページから問題と解答例をテキストで保存できる', async ({ page }) => {
  await page.goto('/scenario/01/q1/answer/');
  await page.getByRole('button', { name: '問題と解答例を共有' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /テキストで保存/ }).click()]);
  const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  expect(text).toContain('## 設問と解答例');
  expect(text).not.toContain('自分の解答');
});

test('問題文にマーカーを引いて消せる', async ({ page }) => {
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  const body = page.locator('.pane-body .body-text');
  // 「〔Y社の概要〕」の次の段落の最初の文を選ぶ
  await body.evaluate((root) => {
    const p = [...root.querySelectorAll('p')].find((x) => x.textContent!.startsWith('Y社は'))!;
    const t = p.firstChild as Text;
    const r = document.createRange();
    r.setStart(t, 0);
    r.setEnd(t, t.data.indexOf('であり'));
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  });
  const bar = page.getByRole('toolbar', { name: 'マーカー' });
  await expect(bar).toBeVisible();
  if (test.info().project.name === 'iphone') {
    // スマホは帯を画面の下（タブのすぐ上）に置き，選択の近くに出るOSのメニューと重ねない
    const b = (await bar.boundingBox())!;
    const tab = (await page.locator('.tabbar').boundingBox())!;
    const selBottom = await page.evaluate(() => window.getSelection()!.getRangeAt(0).getBoundingClientRect().bottom);
    expect(b.y + b.height).toBeLessThanOrEqual(tab.y);
    expect(b.y + b.height).toBeGreaterThan(tab.y - 30);
    expect(b.y).toBeGreaterThan(selBottom + 100);
  }
  await bar.getByRole('button', { name: 'マーカー' }).click();
  await expect(bar).toBeHidden();
  await expect(body.locator('mark.hl')).toHaveText('Y社は，従業員800名の精密部品メーカー');

  // 下線にまたがって引いても，下線の番号には引かない。タップで設問へは移らない
  await body.evaluate((root) => {
    const u = root.querySelector('#ref-u1')!;
    const r = document.createRange();
    r.setStartBefore(u);
    r.setEndAfter(u);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(r);
  });
  await bar.getByRole('button', { name: 'マーカー' }).click();
  await expect(body.locator('#ref-u1 mark.hl')).toHaveText('FS1の電源は切らなかった');
  await expect(body.locator('#ref-u1 .u-mark mark')).toHaveCount(0);

  // 引いた所をタップすると「消す／全部消す」
  await body.locator('mark.hl').first().click();
  await expect(bar.getByRole('button', { name: '消す', exact: true })).toBeVisible();
  await bar.getByRole('button', { name: '消す', exact: true }).click();
  await expect(body.locator('mark.hl')).toHaveCount(1);
  await expect(body.locator('p', { hasText: 'Y社は，従業員800名' }).first()).toContainText('Y社は，従業員800名の精密部品メーカーであり');
  // 選び直して「消す」
  await body.evaluate((root) => {
    const r = document.createRange();
    r.selectNodeContents(root.querySelector('#ref-u1')!);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(r);
  });
  await bar.getByRole('button', { name: '消す' }).click();
  await expect(body.locator('mark.hl')).toHaveCount(0);
});

test('問題と自分の解答をPDF用のページで開ける', async ({ page, context }) => {
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  await answerTab(page);
  await page.locator('#ans-1').fill('メモリ上の痕跡を保全するため');
  await submit(page);
  await page.getByRole('button', { name: '問題と自分の解答を共有' }).click();
  const [pdf] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'PDFで保存' }).click()]);
  await expect(pdf).toHaveURL(/\/scenario\/01\/q1\/print\/\?attempt=.+&auto=1$/);
  // 問題文（図・ログ・表）と，自分の解答・自己採点・解答例・全体の解説が1ページに並ぶ
  await expect(pdf.locator('.pr-title')).toContainText('第1回 問1');
  await expect(pdf.locator('.pr-body figure svg').first()).toBeVisible();
  await expect(pdf.locator('.pr-summary')).toContainText('自己採点');
  await expect(pdf.locator('#r-1')).toContainText('メモリ上の痕跡を保全するため');
  await expect(pdf.locator('#r-1 .r-self')).toContainText('自己採点');
  await expect(pdf.locator('#r-2-3 .r-model')).toContainText('LSASS');
  await expect(pdf.locator('.pr-commentary')).toContainText('学習のポイント');
  await expect(pdf.locator('.pr-meta a')).toHaveText(/^https?:\/\/.+\/scenario\/01\/q1\/$/);
  // 採点のボタンは出さない
  await expect(pdf.locator('.mark-btn')).toHaveCount(0);
});

test('解答・解説ページからPDF用のページ（解答例だけ）を開ける', async ({ page, context }) => {
  await page.goto('/scenario/01/q1/answer/');
  await page.getByRole('button', { name: '問題と解答例を共有' }).click();
  const [pdf] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'PDFで保存' }).click()]);
  await expect(pdf).toHaveURL(/\/print\/\?auto=1$/);
  await expect(pdf.getByRole('heading', { name: '設問と解答例' })).toBeVisible();
  await expect(pdf.getByText('自分の解答')).toHaveCount(0);
});
