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

test('自分のAIに採点してもらい，結果を貼り付けて反映する', async ({ page, context, isMobile }) => {
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  await answerTab(page);
  await page.locator('#ans-1').fill('メモリ上の痕跡を保全するため');
  await submit(page);

  const panel = page.locator('.ai-panel');
  await expect(panel.getByRole('heading', { name: 'AIに採点・解説してもらう' })).toBeVisible();
  // 依頼文：問題文・自分の解答・採点ID が入っている
  await panel.getByText(/依頼文を見る/).click();
  const prompt = panel.getByRole('textbox', { name: 'AIへの依頼文' });
  await expect(prompt).toHaveValue(/私の解答：メモリ上の痕跡を保全するため/);
  await expect(prompt).toHaveValue(/【採点ID: 2-5#b】/);
  await expect(prompt).toHaveValue(/［下線①：FS1の電源は切らなかった］/);
  await expect(prompt).toHaveValue(/```svg/);
  if (!isMobile) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await panel.getByRole('button', { name: '依頼文をコピー' }).click();
    await expect(panel.locator('.ai-msg').first()).toContainText('コピーしました');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('【採点ID: 1】');
  }

  // AIの返答を貼り付けて反映する
  await panel.getByText('AIの採点を反映する').click();
  await panel.getByRole('textbox', { name: 'AIの採点結果' }).fill('採点結果\n1: ○\n2-1#1: △\n2-3: ×\n99: ○');
  await panel.getByRole('button', { name: '反映する' }).click();
  await expect(panel.locator('.ai-import .ai-msg')).toContainText('3件の採点を反映しました');
  await expect(panel.locator('.ai-import .ai-msg')).toContainText('読み取れなかった行：99');
  await expect(page.locator('#r-1 .r-q-score')).toContainText('4点');
  await expect(page.locator('#r-1 .r-tag', { hasText: 'AIの採点' })).toBeVisible();
  // 順不同の1つ目が△（1点），2つ目は未入力で×
  await expect(page.locator('#r-2-1 .r-q-score')).toContainText('1点');
  // 反映した採点は保存される
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.locator('#r-1 .r-q-score')).toContainText('4点');
});

test('解答・解説ページから，AIへの解説の依頼文を作れる', async ({ page }) => {
  await page.goto('/scenario/01/q1/answer/');
  const panel = page.locator('.ai-panel');
  await expect(panel.getByRole('heading', { name: 'AIに解説してもらう' })).toBeVisible();
  await panel.getByText(/依頼文を見る/).click();
  const prompt = panel.getByRole('textbox', { name: 'AIへの依頼文' });
  await expect(prompt).toHaveValue(/解答例：LSASS/);
  await expect(prompt).not.toHaveValue(/私の解答/);
  await expect(panel.getByText('AIの採点を反映する')).toHaveCount(0);
});
