// 教材 Markdown 的結構：標題、段落、巢狀清單。只改顯示方式，不改任何文字。
// 畫面與測試共用，純函式。

export type MdItem = { text: string; children: MdItem[] };
export type MdBlock =
  | { type: "heading"; text: string }
  | { type: "para"; lines: string[] }
  | { type: "list"; items: MdItem[] };

const LIST_LINE = /^(\s*)[-*]\s+(.*)$/;
const HEADING_LINE = /^(#{1,6})\s+(.*)$/;

export function parseMarkdown(markdown: string): MdBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }
    const heading = trimmed.match(HEADING_LINE);
    if (heading) { blocks.push({ type: "heading", text: heading[2] }); i++; continue; }
    if (LIST_LINE.test(line)) {
      const flat: { indent: number; text: string }[] = [];
      while (i < lines.length && LIST_LINE.test(lines[i])) {
        const m = lines[i].match(LIST_LINE)!;
        flat.push({ indent: m[1].replace(/\t/g, "  ").length, text: m[2] });
        i++;
        // 清單項目底下沒有縮排符號的續行，接在同一項後面。
        while (i < lines.length && lines[i].trim() && /^\s+/.test(lines[i]) && !LIST_LINE.test(lines[i]) && !HEADING_LINE.test(lines[i].trim())) {
          flat[flat.length - 1].text += ` ${lines[i].trim()}`;
          i++;
        }
      }
      const root: MdItem[] = [];
      const stack: { indent: number; children: MdItem[] }[] = [{ indent: -1, children: root }];
      for (const f of flat) {
        while (stack.length > 1 && f.indent <= stack[stack.length - 1].indent) stack.pop();
        const item: MdItem = { text: f.text, children: [] };
        stack[stack.length - 1].children.push(item);
        stack.push({ indent: f.indent, children: item.children });
      }
      blocks.push({ type: "list", items: root });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !LIST_LINE.test(lines[i]) && !HEADING_LINE.test(lines[i].trim())) para.push(lines[i++].trim());
    blocks.push({ type: "para", lines: para });
  }
  return blocks;
}

/**
 * 第一層清單項目開頭的「短標籤＋冒號」：全形、半形冒號都算；標籤不超過十二個字，不含句號或逗號。
 * 沒有冒號、但底下有子項目的短項目（例如「補充」），整項就是標籤。
 */
export function splitLabel(item: MdItem): { label: string; body: string } | null {
  const m = item.text.match(/^([^：:。，,．.]{1,12}?)\s*[：:]\s*([\s\S]*)$/);
  if (m && m[1].trim() && !/\*\*|`/.test(m[1]) && !m[2].startsWith("//")) return { label: m[1].trim(), body: m[2] };
  const plain = item.text.trim();
  if (item.children.length && plain.length <= 12 && !/[：:。，,．.]/.test(plain) && !/\*\*|`/.test(plain)) return { label: plain, body: "" };
  return null;
}

export const FACT_LABELS = ["起點", "止點", "主要動作", "神經支配"] as const;
export const SUPPLEMENT_LABELS = ["補充", "解剖變異"];
export const PALPATION_LABEL = "怎麼摸到";

export type SplitKnow = {
  /** 速覽框：起點、止點、主要動作、神經支配（依這個順序）。 */
  facts: MdItem[];
  /** 收進「補充與提醒」的第一層項目。 */
  supplements: MdItem[];
  /** 其餘內容，原順序。 */
  rest: MdBlock[];
};
/** 把認識層的一段內容拆成速覽、補充、其餘；只搬動第一層清單項目，文字不變。 */
export function splitKnow(markdown: string): SplitKnow {
  const facts: MdItem[] = [];
  const supplements: MdItem[] = [];
  const rest: MdBlock[] = [];
  for (const block of parseMarkdown(markdown)) {
    if (block.type !== "list") { rest.push(block); continue; }
    const kept: MdItem[] = [];
    for (const item of block.items) {
      const label = splitLabel(item)?.label;
      if (label && (FACT_LABELS as readonly string[]).includes(label)) facts.push(item);
      else if (label && SUPPLEMENT_LABELS.includes(label)) supplements.push(item);
      else kept.push(item);
    }
    if (kept.length) rest.push({ type: "list", items: kept });
  }
  facts.sort((a, b) => FACT_LABELS.indexOf(splitLabel(a)!.label as typeof FACT_LABELS[number]) - FACT_LABELS.indexOf(splitLabel(b)!.label as typeof FACT_LABELS[number]));
  return { facts, supplements, rest };
}
export const hasPalpation = (blocks: MdBlock[]) =>
  blocks.some((b) => b.type === "list" && b.items.some((item) => splitLabel(item)?.label === PALPATION_LABEL));
