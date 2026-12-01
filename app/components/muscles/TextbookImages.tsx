"use client";
import { useEffect, useState } from "react";
import type { CardRef } from "@/lib/dojo/daoLinks/model";
import { COPYRIGHT_NOTE } from "@/lib/dojo/muscleCards/content";
import type { ImageView } from "@/lib/dojo/muscleCards/service";
import { muscleFetch } from "./muscleApi";

/** 一張卡的教材截圖：網址每次向伺服器現取（伺服器再向 Notion 取當下有效的網址）。 */
export function useTextbookImages(ref: CardRef | null, expected: number) {
  const [images, setImages] = useState<ImageView[] | null>(null);
  const [error, setError] = useState("");
  const key = ref ? `${ref.kind}:${ref.id}` : "";
  useEffect(() => {
    if (!key || !expected) return;
    let live = true;
    const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    muscleFetch<{ images: ImageView[] }>(`/api/dojo/muscles/images?${new URLSearchParams({ kind, id })}`)
      .then((r) => { if (live) setImages(r.images); })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [key, expected]);
  return { images, error };
}

export default function TextbookImages({ images, layers, error, loading }: {
  images: ImageView[] | null; layers: string[]; error?: string; loading?: boolean;
}) {
  const shown = (images ?? []).filter((i) => layers.includes(i.layer));
  if (error) return <p role="alert">教材圖片暫時讀不到：{error}</p>;
  if (loading && !images) return <p className="muscle-muted">讀取教材圖片中…</p>;
  if (!shown.length) return null;
  return <figure className="muscle-images">
    <div className="muscle-image-grid">
      {shown.map((image) => <figure key={image.id} className="muscle-image">
        {/* 教材截圖的網址有時效，每次現取；不經過 next/image 的快取。 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image.url} alt={`${image.label}${image.page ? `，第 ${image.page} 頁` : ""}`} loading="lazy" />
        <figcaption>{image.label}{image.page ? `・第 ${image.page} 頁` : ""}</figcaption>
      </figure>)}
    </div>
    <figcaption className="muscle-copyright">{COPYRIGHT_NOTE}</figcaption>
  </figure>;
}
