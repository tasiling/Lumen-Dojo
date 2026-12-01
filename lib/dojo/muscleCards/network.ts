// 肌肉卡、型態卡、道藏節點、按摩主題接進道藏卡片連結：登記卡片類型、推導自動連結。
import { asNetworkLink, type CardRef, type DaoLink, type NetworkLink } from "../daoLinks/model";
import { MUSCLES, TOPIC_CONTENT, muscleByKey } from "./catalog";
import { TENDENCY_LABELS, type MuscleCardRecord, type PatternCard, type Tendency } from "./model";
import type { ContentIndex, NodeRecord } from "./content";

export const MUSCLE_KIND = "muscle";
export const PATTERN_KIND = "posture-pattern";
export const GROUP_KIND = "group";
export const PROBLEM_KIND = "problem";
export const TOPIC_KIND = "topic";

/** 畫面與服務共用的脈絡：型態卡清單、節點、匯入的型態歸屬。 */
export type NetworkContext = { patterns: PatternCard[]; nodes?: Pick<NodeRecord, "kind" | "id" | "name" | "members" | "note" | "sourceNote">[]; index?: ContentIndex | null };
const topicName = (id: string) => Object.entries(TOPIC_CONTENT).find(([, v]) => v === id)?.[0];

export function cardExists(ref: CardRef, ctx: NetworkContext): boolean {
  if (ref.kind === MUSCLE_KIND) return Boolean(muscleByKey(ref.id));
  if (ref.kind === PATTERN_KIND) return ctx.patterns.some((p) => p.id === ref.id);
  if (ref.kind === GROUP_KIND || ref.kind === PROBLEM_KIND) return Boolean(ctx.nodes?.some((n) => n.kind === ref.kind && n.id === ref.id));
  if (ref.kind === TOPIC_KIND) return Boolean(topicName(ref.id));
  return false;
}
export function cardLabel(ref: CardRef, ctx: NetworkContext): string {
  if (ref.kind === MUSCLE_KIND) return muscleByKey(ref.id)?.name ?? "（已不在目錄的肌肉卡）";
  if (ref.kind === PATTERN_KIND) return ctx.patterns.find((p) => p.id === ref.id)?.name ?? "（找不到的型態卡）";
  if (ref.kind === GROUP_KIND || ref.kind === PROBLEM_KIND)
    return ctx.nodes?.find((n) => n.kind === ref.kind && n.id === ref.id)?.name ?? "（找不到的節點）";
  if (ref.kind === TOPIC_KIND) return topicName(ref.id) ?? "（找不到的主題）";
  return "（尚未支援的卡片類型）";
}
export const KIND_LABELS: Record<string, string> = {
  [MUSCLE_KIND]: "肌肉卡", [PATTERN_KIND]: "姿勢型態", [GROUP_KIND]: "群組", [PROBLEM_KIND]: "問題", [TOPIC_KIND]: "按摩主題",
};

const order = (key: string) => MUSCLES.findIndex((m) => m.key === key);

/**
 * 每個型態有哪些肌肉、偏緊或偏弱：匯入的教材歸屬，加上本人在姿勢評估分頁的選擇（本人有填偏緊偏弱時以本人為準）。
 */
export function patternMembership(cards: MuscleCardRecord[], index: ContentIndex | null | undefined, patternId: string): { muscle: string; tendency: Tendency }[] {
  const map = new Map<string, Tendency>();
  const imported = index?.patterns[patternId];
  for (const m of imported?.tight ?? []) map.set(m, "tight");
  for (const m of imported?.weak ?? []) map.set(m, "weak");
  for (const card of cards)
    for (const p of card.sections.posture?.patterns ?? [])
      if (p.patternId === patternId) map.set(card.key, p.tendency || map.get(card.key) || "");
  return [...map.entries()].map(([muscle, tendency]) => ({ muscle, tendency })).sort((x, y) => order(x.muscle) - order(y.muscle));
}
/** 一條肌肉屬於哪些型態（匯入的與本人選的合在一起）。 */
export function musclePatterns(cards: MuscleCardRecord[], index: ContentIndex | null | undefined, patterns: PatternCard[], key: string) {
  return patterns.flatMap((p) => patternMembership(cards, index, p.id).filter((m) => m.muscle === key).map((m) => ({ pattern: p, tendency: m.tendency })));
}
export function tendencyLabel(index: ContentIndex | null | undefined, patternId: string, tendency: Tendency): string {
  if (tendency === "weak" && index?.patterns[patternId]?.weakLabel) return index.patterns[patternId].weakLabel!;
  return tendency ? TENDENCY_LABELS[tendency] : "";
}

/** 同屬一個型態的肌肉自動互連，也各自連到型態卡。不存檔，每次由資料推導。 */
export function postureLinks(cards: MuscleCardRecord[], patterns: PatternCard[], index?: ContentIndex | null): NetworkLink[] {
  const links: NetworkLink[] = [];
  const name = (k: string) => muscleByKey(k)?.name ?? k;
  for (const pattern of patterns) {
    const members = patternMembership(cards, index, pattern.id);
    const t = (x: Tendency) => tendencyLabel(index, pattern.id, x);
    for (const m of members)
      links.push({
        id: `auto-${pattern.id}-${m.muscle}`,
        a: { kind: MUSCLE_KIND, id: m.muscle },
        b: { kind: PATTERN_KIND, id: pattern.id },
        type: "same-posture",
        note: t(m.tendency) ? `在${pattern.name}中${t(m.tendency)}` : `屬於${pattern.name}`,
        derived: true,
      });
    for (let i = 0; i < members.length; i++)
      for (let j = i + 1; j < members.length; j++) {
        const x = members[i], y = members[j];
        links.push({
          id: `auto-${pattern.id}-${x.muscle}-${y.muscle}`,
          a: { kind: MUSCLE_KIND, id: x.muscle },
          b: { kind: MUSCLE_KIND, id: y.muscle },
          type: "same-posture",
          note: `${pattern.name}：${name(x.muscle)}${t(x.tendency)}、${name(y.muscle)}${t(y.tendency)}`,
          derived: true,
        });
      }
  }
  return links;
}

/** 群組與問題節點：每個成員連到節點，類型分別是「同一個群組」「同一個問題」。節點的說明放進連結說明。 */
export function nodeLinks(nodes: NetworkContext["nodes"]): NetworkLink[] {
  return (nodes ?? []).flatMap((node) =>
    node.members.map((member) => ({
      id: `auto-${node.kind}-${node.id}-${member.kind}-${member.id}`,
      a: member,
      b: { kind: node.kind, id: node.id },
      type: node.kind === GROUP_KIND ? "same-group" as const : "same-problem" as const,
      note: node.note,
      derived: true,
    })),
  );
}

export function networkLinks(stored: DaoLink[], cards: MuscleCardRecord[], ctx: NetworkContext): NetworkLink[] {
  return [...stored.map(asNetworkLink), ...postureLinks(cards, ctx.patterns, ctx.index), ...nodeLinks(ctx.nodes)];
}
