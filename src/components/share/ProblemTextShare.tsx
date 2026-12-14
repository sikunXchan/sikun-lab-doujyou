// 解答・解説ページの「問題と解答例を共有」（PDF・テキスト）
import type { Question } from '../../lib/schema.ts';
import { buildProblemText, type ProblemInfo } from '../../lib/shareText.ts';
import ShareTextButton from './ShareTextButton.tsx';

interface Props {
  info: ProblemInfo;
  bodyText: string;
  questions: Question[];
  fileName: string;
  pdfHref: string;
}

export default function ProblemTextShare(props: Props) {
  return (
    <ShareTextButton
      label="問題と解答例を共有"
      fileName={props.fileName}
      pdfHref={props.pdfHref}
      text={() =>
        buildProblemText({
          info: { ...props.info, url: props.info.url && new URL(props.info.url, location.origin).href },
          bodyText: props.bodyText,
          questions: props.questions,
        })
      }
    />
  );
}
