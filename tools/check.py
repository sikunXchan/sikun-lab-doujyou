#!/usr/bin/env python3
"""問題ファイルの検証（作成者向け）。配点表(scoring.mdx)はサイトが作るので --write-scoring は使わなくてよい。

使い方:
  python3 tools/check.py content/series/scenario/01/q1         # 1問だけ検証
  python3 tools/check.py --all                          # 全問検証
  python3 tools/check.py --all --write-scoring          # 検証して scoring.mdx を生成
"""
import os, re, sys, glob
import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TYPES = {"word", "text", "choice", "blanks", "short"}


def strip_code(s):
    return re.sub(r"```.*?```", "", s, flags=re.S)


def check(qdir):
    errs, warns = [], []
    def E(m): errs.append(m)
    def W(m): warns.append(m)
    for f in ["meta.yaml", "body.mdx", "questions.yaml", "commentary.mdx"]:
        if not os.path.exists(os.path.join(qdir, f)):
            E(f"{f} がない")
    if errs:
        return errs, warns, None, None
    meta = yaml.safe_load(open(os.path.join(qdir, "meta.yaml"), encoding="utf-8"))
    qs = yaml.safe_load(open(os.path.join(qdir, "questions.yaml"), encoding="utf-8"))
    body = open(os.path.join(qdir, "body.mdx"), encoding="utf-8").read()
    comm = open(os.path.join(qdir, "commentary.mdx"), encoding="utf-8").read()

    for k in ["id", "round", "number", "title", "lead", "tags", "timeLimit", "totalPoints", "intent"]:
        if k not in meta:
            E(f"meta.yaml に {k} がない")
    if meta.get("id") != qs.get("id"):
        E("meta.yaml と questions.yaml の id が違う")

    # 本文の部品
    plain = strip_code(body)
    us = [int(x) for x in re.findall(r'<U n="(\d+)">', body)]
    if us != list(range(1, len(us) + 1)):
        E(f"下線の番号が出現順の連番でない: {us}")
    if len(re.findall(r"<U ", body)) != len(re.findall(r"</U>", body)):
        E("<U> の開始と終了の数が合わない")
    blanks_in_body = re.findall(r'<Blank id="([a-z])" ?/>', body)
    order = []
    for b in blanks_in_body:
        if b not in order:
            order.append(b)
    expect = [chr(ord("a") + i) for i in range(len(order))]
    if order != expect:
        E(f"空欄の id が出現順に a から並んでいない: {order}")
    figs = re.findall(r'<Figure n="([^"]+)" src="([^"]+)"', body) + re.findall(r'<Figure n="([^"]+)" src="([^"]+)"', comm)
    for n, src in figs:
        if not os.path.exists(os.path.join(qdir, "figures", src)):
            E(f"図ファイルがない: figures/{src}")
    fig_nums = [n for n, _ in re.findall(r'<Figure n="(\d+)" src="([^"]+)"', body)] + re.findall(r'<Log n="(\d+)"', body)
    fig_nums_sorted = sorted(int(x) for x in fig_nums)
    if fig_nums_sorted != list(range(1, len(fig_nums_sorted) + 1)):
        E(f"図（Figure と Log）の番号が 1 からの連番でない: {fig_nums_sorted}")
    tables = [int(x) for x in re.findall(r'<TableTitle n="(\d+)">', body)]
    if tables != list(range(1, len(tables) + 1)):
        E(f"表の番号が連番でない: {tables}")
    if re.search(r"[{}]", plain):
        E("本文のコードブロック外に { } がある（MDX で壊れる）")
    for tag in ["Log", "Note", "TableTitle"]:
        if len(re.findall(rf"<{tag}[ >]", body)) != len(re.findall(rf"</{tag}>", body)):
            E(f"<{tag}> の開始と終了の数が合わない")

    valid_refs = {f"u{n}" for n in us} | {f"blank-{b}" for b in order} | {f"fig{n}" for n in fig_nums} | {f"table{n}" for n in tables}

    # 設問
    total = 0
    ids = set()
    used_u, used_b = set(), set()
    for q in qs.get("questions", []):
        qid = q.get("id", "?")
        if qid in ids:
            E(f"設問 id が重複: {qid}")
        ids.add(qid)
        for k in ["id", "label", "group", "prompt", "type", "points", "answer", "explanation"]:
            if k not in q:
                E(f"{qid}: {k} がない")
        t = q.get("type")
        if t not in TYPES:
            E(f"{qid}: type が不正 {t}")
        pts = q.get("points", 0)
        total += pts
        for r in q.get("refs", []):
            if r not in valid_refs:
                E(f"{qid}: refs の {r} が本文にない")
            if r.startswith("u"):
                used_u.add(r)
            if r.startswith("blank-"):
                used_b.add(r[6:])
        sc = q.get("scoring", {}) or {}
        if t == "text":
            if "lines" not in q:
                E(f"{qid}: text なのに lines がない")
            if not q.get("keyPoints"):
                E(f"{qid}: keyPoints がない")
            for k in ["full", "partial", "partialPoints"]:
                if k not in sc:
                    E(f"{qid}: scoring.{k} がない")
            if q.get("unordered"):
                n = q["unordered"]
                if len(q.get("answers", [])) != n:
                    E(f"{qid}: answers の数が unordered と違う")
                if q.get("pointsEach", 0) * n != pts:
                    E(f"{qid}: pointsEach × 個数 が points と違う")
                pmax = q.get("pointsEach", 0)
            else:
                pmax = pts
            if "partialPoints" in sc and not (0 < sc["partialPoints"] < pmax):
                E(f"{qid}: partialPoints が範囲外")
        if t == "blanks":
            bl = q.get("blanks", [])
            if sum(b.get("points", 0) for b in bl) != pts:
                E(f"{qid}: 空欄の配点の合計 {sum(b.get('points',0) for b in bl)} が points {pts} と違う")
            for b in bl:
                used_b.add(b.get("id"))
                if b.get("id") not in order:
                    E(f"{qid}: 空欄 {b.get('id')} が本文にない")
                if b.get("type") == "text" and not b.get("keyPoints"):
                    W(f"{qid}: 空欄 {b.get('id')} は文で答えるのに keyPoints がない")
        if t == "choice" and not q.get("options"):
            E(f"{qid}: choice なのに options がない")
    if total != qs.get("totalPoints", 50) or total != 50:
        E(f"配点の合計が {total} 点（50点にする）")
    for b in order:
        if b not in used_b:
            E(f"空欄 {b} を問う設問がない")
    for n in us:
        if f"u{n}" not in used_u:
            W(f"下線{n} を refs で参照する設問がない")
    nq = len(qs.get("questions", []))
    if not 12 <= sum((len(q.get('blanks', [])) if q.get('type') == 'blanks' else (q.get('unordered') or 1)) for q in qs.get('questions', [])) + 0 <= 40:
        W("解答数が少ない")
    nchar = len(re.sub(r"\s", "", body))
    if nchar < 6000:
        W(f"本文が短い（{nchar}字）")
    return errs, warns, meta, qs


CIRC = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮"


def scoring_mdx(meta, qs):
    L = [f"## 配点と採点基準（{meta['title']}）", "",
         "配点は本サイト独自のものです。採点の考え方は「採点基準・配点の方針」のページを参照してください。", "",
         "| 設問 | 種類 | 配点 | 部分点 | ○（満点）の条件 |", "| --- | --- | --- | --- | --- |"]
    kind = {"word": "字句", "short": "短答", "choice": "選択", "blanks": "空欄", "text": "記述"}
    for q in qs["questions"]:
        t = q["type"]
        if t == "blanks":
            for b in q["blanks"]:
                cond = "／".join(b.get("keyPoints", [])) or "正解または別解と一致"
                part = b.get("scoring", {}).get("partialPoints", "—") if b.get("type") == "text" else "—"
                L.append(f"| {q['label']} {b['id']} | {'記述' if b.get('type')=='text' else '字句'} | {b['points']} | {part} | {cond} |")
        else:
            k = kind[t] + (f"（{q['lines']}行）" if t == "text" else "")
            if q.get("unordered"):
                k += f"・順不同{q['unordered']}つ"
            pts = f"{q['points']}" + (f"（各{q['pointsEach']}）" if q.get("unordered") else "")
            part = q.get("scoring", {}).get("partialPoints", "—") if t == "text" else "—"
            cond = "／".join(q.get("keyPoints", [])) if t == "text" else "正解または別解と一致"
            L.append(f"| {q['label']} | {k} | {pts} | {part} | {cond} |")
    L += ["", f"合計 {sum(q['points'] for q in qs['questions'])} 点", ""]
    return "\n".join(L)


def main():
    args = sys.argv[1:]
    write = "--write-scoring" in args
    if "--all" in args:
        dirs = sorted(glob.glob(os.path.join(ROOT, "content/series/*/*/q*")))
    else:
        dirs = [a for a in args if not a.startswith("--")]
    bad = 0
    for d in dirs:
        errs, warns, meta, qs = check(d)
        rel = os.path.relpath(d, ROOT)
        status = "OK" if not errs else "NG"
        print(f"[{status}] {rel}")
        for e in errs:
            print("   エラー:", e)
        for w in warns:
            print("   注意:", w)
        if errs:
            bad += 1
        elif write:
            open(os.path.join(d, "scoring.mdx"), "w", encoding="utf-8").write(scoring_mdx(meta, qs))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
