// 問題データだけを検証する（npm run validate）。ビルドでも同じ検証が走る。
import { fileURLToPath } from 'node:url';
import { validateAll } from '../src/lib/validate.ts';

const { errors, warnings } = validateAll(fileURLToPath(new URL('../content/series', import.meta.url)));
for (const w of warnings) console.warn(`注意：${w}`);
for (const e of errors) console.error(`誤り：${e}`);
console.log(errors.length ? `誤りが ${errors.length} 件あります。` : '問題データの検証：OK');
process.exit(errors.length ? 1 : 0);
