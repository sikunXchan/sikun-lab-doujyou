import { expect, test } from '@playwright/test';

// 一覧 → 演習 → 提出 → 自己採点 → 履歴 を通す
test('一覧から解いて採点し，履歴に残る', async ({ page, isMobile }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'しくん道場' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /セキュリティシナリオ/ })).toBeVisible();
  const row = page.locator('tbody tr').first();
  await expect(row).toContainText('未着手');
  await row.getByRole('link').click();

  await expect(page.locator('.bar-title')).toContainText('問1');

  // 本文の下線①をタップすると設問1(1)の解答欄へ移る
  await page.locator('#ref-u1 .u-text').click();
  if (isMobile) await expect(page.locator('[data-tab-button="answer"]')).toHaveAttribute('aria-selected', 'true');
  const a11 = page.locator('#ans-1-1');
  await expect(a11).toBeVisible();
  await a11.fill('メモリ上に残る攻撃の痕跡を保全するため');
  await expect(page.locator('#q-1-1 .count')).toContainText('19字');

  // 設問側の「本文の該当箇所へ」で本文に戻る
  await page.locator('#q-1-1').getByRole('button', { name: '本文の下線1へ' }).click();
  await expect(page.locator('#ref-u1')).toBeInViewport();

  // 空欄・短答・順不同
  if (isMobile) await page.locator('[data-tab-button="answer"]').click();
  await page.locator('#ans-2-2-a').fill('LSASS');
  await page.locator('#ans-3-2').fill('11/16 23:26');
  await page.locator('#ans-2-1-1').fill('木村さんは休業中で利用していないと回答している');

  // 自動保存：再読み込みしても残る
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator('#ans-1-1')).toHaveValue('メモリ上に残る攻撃の痕跡を保全するため');
  await expect(page.locator('#ans-2-2-a')).toHaveValue('LSASS');
  await expect(page.locator('.timer')).toContainText('残り');

  // 提出
  await page.getByRole('button', { name: '提出', exact: true }).click();
  await page.getByRole('button', { name: '提出する' }).click();
  await expect(page).toHaveURL(/\/result\/\?attempt=/);

  // 字句と短答は一致すれば自動で○
  await expect(page.locator('#r-2-2 .r-q-score')).toContainText('2点');
  await expect(page.locator('#r-3-2 .r-q-score')).toContainText('2点');
  // 未入力の記述は×
  await expect(page.locator('#r-3-4 .r-q-score')).toContainText('0点');

  // 要点を一つだけチェックすると△（配点の半分）
  const q11 = page.locator('#r-1-1');
  await q11.getByText('メモリ上の情報（プロセス，通信先，暗号鍵など）に触れている').click();
  await expect(q11.getByRole('button', { name: '△ 部分点' })).toHaveAttribute('aria-pressed', 'true');
  await expect(q11.locator('.r-q-score')).toContainText('1.5点');
  await q11.getByRole('button', { name: '○ 満点' }).click();
  await expect(q11.locator('.r-q-score')).toContainText('3点');

  // 残りを×で埋める
  for (const id of ['1-2', '2-1', '2-3', '2-4', '2-5', '2-6', '2-7', '2-8', '3-1', '3-3', '3-4']) {
    const b = page.locator(`#r-${id}`).getByRole('button', { name: '× 0点' });
    if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click();
  }
  // 3 + 2 + 2 = 7点 → 14.0点
  await expect(page.locator('.r-score-num')).toHaveText('14.0');
  await expect(page.locator('.r-pass')).toContainText('－46.0点');

  // 採点は保存されていて，履歴に出る
  await page.waitForTimeout(400);
  await page.goto('/history/');
  await expect(page.locator('.history-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.history-table')).toContainText('14.0');
  await page.goto('/');
  await expect(page.locator('tbody tr').first()).toContainText('採点済み');
  await expect(page.locator('tbody tr').first()).toContainText('14.0点');
});

test('時間切れ後の入力は「時間外の解答あり」になる', async ({ page }) => {
  await page.clock.install();
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  await page.getByRole('button', { name: '開始' }).click();
  await page.clock.fastForward(76 * 60_000);
  await expect(page.locator('.timer')).toContainText('超過');
  if (await page.locator('[data-tab-button="answer"]').isVisible()) await page.locator('[data-tab-button="answer"]').click();
  await page.locator('#ans-1-1').fill('遅れて書いた');
  await page.getByRole('button', { name: '提出', exact: true }).click();
  await page.getByRole('button', { name: '提出する' }).click();
  await expect(page.locator('.r-overtime')).toContainText('時間外の解答あり');
  await expect(page.locator('.r-overtime')).toContainText('設問1(1)');
});

test('×と△の小問だけを解き直す復習モード', async ({ page }) => {
  await page.goto('/scenario/01/q1/');
  await page.waitForSelector('.controls .btn');
  if (await page.locator('[data-tab-button="answer"]').isVisible()) await page.locator('[data-tab-button="answer"]').click();
  await page.locator('#ans-2-2-a').fill('LSASS');
  await page.locator('#ans-3-2').fill('11/16 23:26');
  await page.getByRole('button', { name: '提出', exact: true }).click();
  await page.getByRole('button', { name: '提出する' }).click();
  // 自動判定されない記述（未入力は×）以外に，○を付けた1問を除く
  await page.locator('#r-1-1').getByRole('button', { name: '○ 満点' }).click();
  for (const id of ['1-2', '2-1', '2-3', '2-4', '2-5', '2-6', '2-7', '2-8', '3-1', '3-3', '3-4']) {
    await expect(page.locator(`#r-${id} .r-q-score`)).toContainText('0点');
  }
  const btn = page.getByRole('button', { name: /×と△の小問だけ解き直す（11問）/ });
  await expect(btn).toBeEnabled();
  await btn.click();
  await expect(page.locator('.answers .notice')).toContainText('復習モード');
  await expect(page.locator('.answers .q')).toHaveCount(11);
  await expect(page.locator('#q-1-1')).toHaveCount(0);
});
