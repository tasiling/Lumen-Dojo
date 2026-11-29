import { Fragment, type ReactNode } from "react";

// 教材內容的顯示：只處理內容檔用到的標題、巢狀清單、粗體與行內程式碼。
// 一律轉成 React 元素、不插入 HTML；認不出來的行照原樣顯示。

/** 清單項目開頭的常見標籤（起點、止點……）排成比較好讀的樣子；存的內容不變。 */
const LABELS = [
  "起點", "止點", "主要動作", "神經支配", "怎麼摸到", "測試姿勢", "施力位置與方向", "穩定方式", "協同肌",
  "日常與運動中的角色", "客人常見主訴", "伸展與強化", "補充", "書上另列", "書上提醒", "用哪個測試確認",
];

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] !== undefined ? <strong key={`${key}-${n++}`}>{m[1]}</strong> : <code key={`${key}-${n++}`}>{m[2]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function item(text: string, key: string): ReactNode {
  const m = text.match(/^([^：:]{1,12})[：:]/);
  if (m && LABELS.includes(m[1])) return <><span className="md-label">{m[1]}</span>{inline(text.slice(m[0].length), key)}</>;
  return inline(text, key);
}

type Node = { text: string; children: Node[] };
function lists(lines: { indent: number; text: string }[]): Node[] {
  const root: Node[] = [];
  const stack: { indent: number; children: Node[] }[] = [{ indent: -1, children: root }];
  for (const l of lines) {
    while (stack.length > 1 && l.indent <= stack[stack.length - 1].indent) stack.pop();
    const node: Node = { text: l.text, children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push({ indent: l.indent, children: node.children });
  }
  return root;
}
function List({ nodes, k }: { nodes: Node[]; k: string }) {
  return <ul>{nodes.map((n, i) => <li key={i}>{item(n.text, `${k}-${i}`)}{n.children.length > 0 && <List nodes={n.children} k={`${k}-${i}`} />}</li>)}</ul>;
}

export default function MarkdownBlock({ markdown, className }: { markdown: string; className?: string }) {
  const lines = markdown.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }
    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push(<p key={i} className="md-heading">{inline(heading[2], `h${i}`)}</p>);
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: { indent: number; text: string }[] = [];
      const start = i;
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)[-*]\s+(.*)$/)!;
        items.push({ indent: m[1].replace(/\t/g, "  ").length, text: m[2] });
        i++;
        // 清單項目底下沒有縮排符號的續行，接在同一項後面。
        while (i < lines.length && lines[i].trim() && !/^\s*[-*]\s+/.test(lines[i]) && /^\s+/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i].trim())) {
          items[items.length - 1].text += ` ${lines[i].trim()}`;
          i++;
        }
      }
      blocks.push(<List key={start} nodes={lists(items)} k={`l${start}`} />);
      continue;
    }
    const start = i;
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*[-*]\s+/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i].trim())) para.push(lines[i++].trim());
    blocks.push(<p key={start}>{para.map((p, j) => <Fragment key={j}>{j > 0 && <br />}{inline(p, `p${start}-${j}`)}</Fragment>)}</p>);
  }
  return <div className={`md-block${className ? ` ${className}` : ""}`}>{blocks}</div>;
}
