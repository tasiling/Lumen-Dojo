import { Fragment, type ReactNode } from "react";
import { parseMarkdown, splitLabel, type MdBlock, type MdItem } from "@/lib/dojo/muscleCards/markdownTree";

// 教材內容的顯示元件（肌肉卡、群組卡成員、型態卡、共用筆記、按摩主題共用）。
// 一律轉成 React 元素、不插入 HTML；只改排法，文字原樣顯示。

/** 第二層以下的常見標籤維持行內樣式。 */
const INLINE_LABELS = [
  "起點", "止點", "主要動作", "神經支配", "怎麼摸到", "測試姿勢", "施力位置與方向", "穩定方式", "協同肌",
  "日常與運動中的角色", "客人常見主訴", "伸展與強化", "補充", "書上另列", "書上提醒", "用哪個測試確認",
];

export function inline(text: string, key: string): ReactNode[] {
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
function nestedItem(text: string, key: string): ReactNode {
  const m = text.match(/^([^：:]{1,12})[：:]/);
  if (m && INLINE_LABELS.includes(m[1])) return <><span className="md-label">{m[1]}</span>{inline(text.slice(m[0].length), key)}</>;
  return inline(text, key);
}
function SubList({ items, k }: { items: MdItem[]; k: string }) {
  return <ul className="md-sub">{items.map((n, i) => <li key={i}>{nestedItem(n.text, `${k}-${i}`)}{n.children.length > 0 && <SubList items={n.children} k={`${k}-${i}`} />}</li>)}</ul>;
}

/** 第一層清單：有「短標籤＋冒號」的項目，標籤在上、內容在下；各項之間用細分隔線。 */
export function TopItems({ items, k, beforeItem }: { items: MdItem[]; k: string; beforeItem?: (item: MdItem, label: string | null) => ReactNode }) {
  return <ul className="md-top">{items.map((item, i) => {
    const split = splitLabel(item);
    const key = `${k}-${i}`;
    return <Fragment key={i}>
      {beforeItem?.(item, split?.label ?? null)}
      {split
        ? <li className="md-labeled">
          <span className="md-item-label">{split.label}</span>
          {split.body && <div className="md-item-body">{inline(split.body, key)}</div>}
          {item.children.length > 0 && <SubList items={item.children} k={key} />}
        </li>
        : <li>{inline(item.text, key)}{item.children.length > 0 && <SubList items={item.children} k={key} />}</li>}
    </Fragment>;
  })}</ul>;
}

export function Blocks({ blocks, beforeItem, k = "b" }: { blocks: MdBlock[]; beforeItem?: (item: MdItem, label: string | null) => ReactNode; k?: string }) {
  return <>{blocks.map((block, i) => {
    if (block.type === "heading") return <p key={i} className="md-heading">{inline(block.text, `${k}h${i}`)}</p>;
    if (block.type === "para") return <p key={i}>{block.lines.map((line, j) => <Fragment key={j}>{j > 0 && <br />}{inline(line, `${k}p${i}-${j}`)}</Fragment>)}</p>;
    return <TopItems key={i} items={block.items} k={`${k}l${i}`} beforeItem={beforeItem} />;
  })}</>;
}

/** 速覽框：起點、止點、主要動作、神經支配；標籤在上、內容在下。 */
export function FactsBox({ items, k }: { items: MdItem[]; k: string }) {
  if (!items.length) return null;
  return <div className="md-facts" aria-label="速覽"><TopItems items={items} k={k} /></div>;
}

export default function MarkdownBlock({ markdown, blocks, className, beforeItem }: {
  markdown?: string; blocks?: MdBlock[]; className?: string; beforeItem?: (item: MdItem, label: string | null) => ReactNode;
}) {
  return <div className={`md-block${className ? ` ${className}` : ""}`}><Blocks blocks={blocks ?? parseMarkdown(markdown ?? "")} beforeItem={beforeItem} /></div>;
}
