// 讀 zip 檔（素材包）：只支援不壓縮與 deflate、不支援加密與 zip64。
// 每個檔案在需要時才解壓；檔名、數量、解壓後大小都有上限，防止路徑跳脫與壓縮炸彈。
import { inflateRawSync } from "node:zlib";

export const ZIP_LIMITS = { entries: 2000, entryBytes: 20 * 1024 * 1024, totalBytes: 300 * 1024 * 1024 };
export type ZipEntry = { name: string; size: number; read(): Buffer };
export class ZipError extends Error {}

function findEnd(buf: Buffer): number {
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) if (buf.readUInt32LE(i) === 0x06054b50) return i;
  throw new ZipError("不是有效的 zip 檔（找不到目錄結尾）");
}
/** 檔名只能是相對路徑，不能跳出素材包資料夾。 */
export function safeName(name: string): string | null {
  const n = name.replace(/\\/g, "/");
  if (!n || n.startsWith("/") || /^[a-zA-Z]:/.test(n) || n.split("/").some((p) => p === "..")) return null;
  return n;
}

export function readZip(buf: Buffer): ZipEntry[] {
  const end = findEnd(buf);
  const count = buf.readUInt16LE(end + 10);
  let offset = buf.readUInt32LE(end + 16);
  if (count > ZIP_LIMITS.entries) throw new ZipError("zip 裡的檔案太多");
  const entries: ZipEntry[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) throw new ZipError("zip 目錄損壞");
    const flags = buf.readUInt16LE(offset + 8);
    const method = buf.readUInt16LE(offset + 10);
    const compressed = buf.readUInt32LE(offset + 20);
    const size = buf.readUInt32LE(offset + 24);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const local = buf.readUInt32LE(offset + 42);
    const raw = buf.subarray(offset + 46, offset + 46 + nameLength).toString(flags & 0x800 ? "utf8" : "utf8");
    offset += 46 + nameLength + extraLength + commentLength;
    if (raw.endsWith("/")) continue;
    const name = safeName(raw);
    if (!name) throw new ZipError(`zip 裡有不安全的檔名：${raw}`);
    if (flags & 1) throw new ZipError("不支援加密的 zip");
    if (compressed === 0xffffffff || size === 0xffffffff) throw new ZipError("不支援 zip64");
    if (method !== 0 && method !== 8) throw new ZipError(`不支援的壓縮方式：${name}`);
    if (size > ZIP_LIMITS.entryBytes) throw new ZipError(`檔案太大：${name}`);
    total += size;
    if (total > ZIP_LIMITS.totalBytes) throw new ZipError("zip 解壓後太大");
    entries.push({
      name,
      size,
      read() {
        if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new ZipError(`zip 檔案損壞：${name}`);
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const data = buf.subarray(start, start + compressed);
        if (data.length !== compressed) throw new ZipError(`zip 檔案不完整：${name}`);
        const out = method === 0 ? Buffer.from(data) : inflateRawSync(data, { maxOutputLength: ZIP_LIMITS.entryBytes });
        if (out.length !== size) throw new ZipError(`zip 檔案大小不符：${name}`);
        return out;
      },
    });
  }
  return entries;
}

/** 素材包可能多包一層資料夾：以 manifest/cards.json 所在的位置當根目錄。 */
export function bundleReader(entries: ZipEntry[]) {
  const manifest = entries.find((e) => e.name === "manifest/cards.json" || e.name.endsWith("/manifest/cards.json"));
  if (!manifest) throw new ZipError("素材包裡找不到 manifest/cards.json");
  const root = manifest.name.slice(0, manifest.name.length - "manifest/cards.json".length);
  const byPath = new Map(entries.filter((e) => e.name.startsWith(root)).map((e) => [e.name.slice(root.length), e]));
  const cache = new Map<string, string>();
  return {
    has: (path: string) => byPath.has(path),
    text(path: string): string | null {
      if (cache.has(path)) return cache.get(path)!;
      const e = byPath.get(path);
      if (!e) return null;
      const t = e.read().toString("utf8");
      cache.set(path, t);
      return t;
    },
    bytes: (path: string) => byPath.get(path)?.read() ?? null,
    size: (path: string) => byPath.get(path)?.size ?? 0,
  };
}
export type BundleReader = ReturnType<typeof bundleReader>;
