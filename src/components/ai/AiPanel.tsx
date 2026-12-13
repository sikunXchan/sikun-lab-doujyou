// 自分のAI（Claude，ChatGPT など）に採点・解説してもらう。
// 依頼文（問題文・設問・解答例・採点基準，採点のときは自分の解答も）をコピー・共有・保存し，
// AIが返した採点結果を貼り付けるとサイトの ○△× に反映する。
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Mark } from '../../lib/attempt.ts';
import { buildPrompt, parseAiGrades, type PromptInfo } from '../../lib/aiPrompt.ts';
import { partsOf, type Question } from '../../lib/schema.ts';
import type { AnswerValue } from '../../lib/attempt.ts';

interface Props {
  mode: 'grade' | 'explain';
  info: PromptInfo;
  bodyText: string;
  questions: Question[];
  questionIds?: string[];
  answers?: Record<string, AnswerValue>;
  fileName: string; // 保存するときのファイル名（拡張子なし）
  onImport?: (marks: Record<string, Mark>) => void; // 採点のときだけ
}

const AIS: [string, string][] = [
  ['Claude', 'https://claude.ai/new'],
  ['ChatGPT', 'https://chatgpt.com/'],
  ['Gemini', 'https://gemini.google.com/app'],
];

export default function AiPanel(props: Props) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const grade = props.mode === 'grade';
  // 共有シートがあるか（サーバーで作るHTMLと合わせるため，表示のあとで調べる）
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);

  const text = useMemo(
    () =>
      buildPrompt({
        mode: props.mode,
        info: props.info,
        bodyText: props.bodyText,
        questions: props.questions,
        questionIds: props.questionIds,
        answers: props.answers,
      }),
    [props.mode, props.questionIds, props.answers],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(`依頼文（${text.length.toLocaleString()}字）をコピーしました。AIのチャットに貼り付けて送ってください。`);
    } catch {
      setMsg('コピーできませんでした。下の「依頼文を見る」から全体を選んでコピーするか，ファイルで保存してください。');
    }
  };

  const file = () => new File([text], `${props.fileName}.md`, { type: 'text/markdown' });

  const share = async () => {
    // スマホでは共有シートから ChatGPT や Claude のアプリへ送れる
    try {
      const f = file();
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: props.fileName });
      else await navigator.share({ text });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg('共有できませんでした。コピーかファイルの保存を使ってください。');
    }
  };

  const save = () => {
    const url = URL.createObjectURL(file());
    const a = document.createElement('a');
    a.href = url;
    a.download = `${props.fileName}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg('ファイルを保存しました。AIのチャットに添付して「この依頼のとおりにお願いします」と送ってください。');
  };

  const importGrades = () => {
    const parts = props.questions.filter((q) => !props.questionIds || props.questionIds.includes(q.id)).flatMap((q) => partsOf(q));
    const { marks, ignored } = parseAiGrades(pasted, parts);
    const n = Object.keys(marks).length;
    if (n === 0) {
      setImportMsg('採点結果が見つかりませんでした。AIの返答の最後にある「採点結果」のブロック（「1: ○」のような行）を貼り付けてください。');
      return;
    }
    props.onImport?.(marks);
    const missing = parts.length - n;
    setImportMsg(
      `${n}件の採点を反映しました。` +
        (missing > 0 ? `残り${missing}件はAIの結果になかったので，自分で採点してください。` : '') +
        (ignored.length ? `（読み取れなかった行：${ignored.join('，')}）` : ''),
    );
    setPasted('');
  };


  return (
    <section class="ai-panel" aria-labelledby={`ai-${props.mode}`}>
      <h2 class="ai-title" id={`ai-${props.mode}`}>
        {grade ? 'AIに採点・解説してもらう' : 'AIに解説してもらう'}
      </h2>
      <p class="ai-lead">
        {grade
          ? '自分の解答と，この問題の問題文・図・解答例・採点基準をまとめた依頼文を作ります。使っているAI（Claude，ChatGPT など）に送ると，設問ごとに○△×と理由を返してくれます。'
          : '問題文・図・解答例・採点基準をまとめた依頼文を作ります。使っているAI（Claude，ChatGPT など）に送ると，設問ごとに解説してくれます。続けて質問もできます。'}
      </p>
      <div class="ai-actions">
        <button type="button" class="btn btn-ink" onClick={copy}>
          依頼文をコピー
        </button>
        {canShare && (
          <button type="button" class="btn" onClick={share}>
            AIのアプリに送る
          </button>
        )}
        <button type="button" class="btn" onClick={save}>
          ファイルで保存
        </button>
        <span class="ai-open">
          開く：
          {AIS.map(([name, href]) => (
            <a key={name} href={href} target="_blank" rel="noopener noreferrer">
              {name}
            </a>
          ))}
        </span>
      </div>
      <p class="ai-msg" role="status">
        {msg}
      </p>
      <details class="ai-preview">
        <summary>依頼文を見る（{text.length.toLocaleString()}字）</summary>
        <textarea readOnly value={text} rows={12} aria-label="AIへの依頼文" onFocus={(e) => e.currentTarget.select()} />
      </details>
      {grade && props.onImport && (
        <details class="ai-import">
          <summary>AIの採点を反映する</summary>
          <p class="muted small">AIの返答の最後にある「採点結果」のブロックを貼り付けてください（返答全体を貼っても読み取れます）。反映した印は，あとから自分で変えられます。</p>
          <textarea value={pasted} rows={6} aria-label="AIの採点結果" placeholder={'採点結果\n1: ○\n2-1#1: △\n…'} onInput={(e) => setPasted(e.currentTarget.value)} />
          <div class="ai-actions">
            <button type="button" class="btn" disabled={!pasted.trim()} onClick={importGrades}>
              反映する
            </button>
          </div>
          <p class="ai-msg" role="status">
            {importMsg}
          </p>
        </details>
      )}
      <p class="muted small">依頼文はこの端末の中で作ります。このサイトからAIへ直接は送りません（コピーや共有したものを自分で送ります）。</p>
    </section>
  );
}
