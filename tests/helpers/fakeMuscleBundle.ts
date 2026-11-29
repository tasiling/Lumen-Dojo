// 假的素材包：結構和真正的素材包相同（manifest、內容檔、圖片），文字全部是編的。
import { deflateRawSync } from "node:zlib";
import { MUSCLES, TFH_MUSCLES } from "../../lib/dojo/muscleCards/catalog";

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
/** 最小的 zip 寫入：文字用 deflate、圖片不壓縮。 */
export function makeZip(files: { name: string; data: Buffer; store?: boolean }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const body = f.store ? f.data : deflateRawSync(f.data);
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(f.store ? 0 : 8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(f.data.length, 22); local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(f.store ? 0 : 8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(f.data.length, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const MANIFEST_IDS: Record<string, string> = { peroneals: "fibularis" };
const MANIFEST_REGIONS: Record<string, string> = { gluteal: "hip", leg: "calf" };
export const FAKE_JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex");

/** 產生假素材包。每張卡一節假內容；上斜方肌和肩胛提肌之間有一條假連結。 */
export function makeFakeBundle(root = "lumen-dojo-muscle-content/"): Buffer {
  const content: string[] = ["# 假內容檔", "狀態：假的", ""];
  const cards = MUSCLES.map((m) => {
    const heading = `## ${m.name}（第 1–2 頁）`;
    content.push(heading, "", "**認識**", `- 起點：${m.name}的假起點`, "", "**徒手肌力測試**", "- 測試姿勢：假姿勢", "",
      "**觸康健檢測**", "- 對應經絡：假；其餘欄位依觸康健教材填", "", "**運用**", "- 伸展與強化：假伸展", "- 對客人的英文解說句：（由你寫）", "", "---", "");
    const tfh = TFH_MUSCLES.find((t) => t.muscle === m.key);
    return {
      id: MANIFEST_IDS[m.key] ?? m.key, nameZh: m.name, nameEn: `Fake ${m.key}`, region: MANIFEST_REGIONS[m.region] ?? m.region,
      onOriginalList: true, layout: "single", source: { file: "content/fake.md", heading },
      tfhMeridian: tfh?.meridian ?? null, tfhOrder: tfh ? TFH_MUSCLES.indexOf(tfh) + 1 : null, images: [], annotations: [], aliases: [],
    };
  });
  content.push("## 連結（依書中內容建立）", "", "- 協同（書上直接列出）", "  - 上斜方肌—肩胛提肌（假說明）", "- 同一個測試：上斜方肌、肩胛提肌（假測試）", "",
    "## 假型態（第 3 頁）", "", "- 假型態說明", "", "## 假共用筆記（第 4 頁）", "", "- 只存一份的假筆記", "", "## 假主題（第 5 頁）", "", "- 假主題內容", "");
  const manifest = {
    "manifest/cards.json": { cards },
    "manifest/nodes.json": {
      postureTypes: [{ id: "upper-cross", nameZh: "上交叉症候群", nameEn: "Fake cross", source: { file: "content/fake.md", heading: "## 假型態（第 3 頁）" }, tight: ["upper-trapezius"], weak: ["rhomboids"], images: [] }],
      nodes: [{ id: "group:antigravity", kind: "group", nameZh: "假群組", members: ["quadriceps", "gluteus-maximus"] }, { id: "problem:itb", kind: "problem", nameZh: "假問題", members: ["upper-trapezius", "topic:massage-evidence"], note: "假節點說明" }],
      sharedNotes: [{ id: "note:test-abc", titleZh: "假共用筆記", showOn: "所有肌肉卡的徒手肌力測試分頁", source: { file: "content/fake.md", heading: "## 假共用筆記（第 4 頁）" } }],
    },
    "manifest/topics.json": { topics: [{ id: "topic:massage-evidence", nameZh: "按摩的證據", pages: "5", source: { file: "content/fake.md", heading: "## 假主題（第 5 頁）" } }] },
    "manifest/images.json": { images: [
      { file: "images/fake-trap.jpg", page: 1, label: "假位置圖", layer: "認識／位置", attachTo: ["upper-trapezius"] },
      { file: "images/fake-levator.jpg", page: 2, label: "假測試圖", layer: "測試／徒手肌力測試", attachTo: ["levator-scapulae"] },
      { file: "images/fake-cross.jpg", page: 3, label: "假型態圖", layer: "姿勢型態卡", attachTo: ["posture:upper-cross"] },
    ] },
  };
  return makeZip([
    ...Object.entries(manifest).map(([name, v]) => ({ name: root + name, data: Buffer.from(JSON.stringify(v)) })),
    { name: `${root}content/fake.md`, data: Buffer.from(content.join("\n")) },
    ...["fake-trap", "fake-levator", "fake-cross"].map((n) => ({ name: `${root}images/${n}.jpg`, data: FAKE_JPEG, store: true })),
  ]);
}
