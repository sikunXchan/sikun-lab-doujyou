// アイコンのPNGを作る（node scripts/make-icons.cjs。Playwright の Chromium を使う）
const { chromium } = require('playwright');
const path = require('node:path');
const font = 'file://' + path.resolve(__dirname, '../node_modules/@fontsource/noto-serif-jp/files/noto-serif-jp-japanese-400-normal.woff2');
(async () => {
  const b = await chromium.launch();
  for (const [file, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>@font-face{font-family:M;src:url(${font})}html,body{margin:0}
      div{width:${size}px;height:${size}px;background:#FAF8F3;display:grid;place-items:center}
      span{font:${size * 0.5}px/1 M;color:#1C1B19;border:${size * 0.035}px solid #1C1B19;width:${size * 0.66}px;height:${size * 0.66}px;display:grid;place-items:center;box-sizing:border-box}</style>
      <div><span>支</span></div>`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.resolve(__dirname, '../public', file) });
  }
  await b.close();
})();
