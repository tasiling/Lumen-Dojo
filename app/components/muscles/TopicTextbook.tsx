"use client";
import { useEffect, useState } from "react";
import MarkdownBlock from "./MarkdownBlock";
import TextbookImages, { useTextbookImages } from "./TextbookImages";
import { muscleFetch } from "./muscleApi";
import { TOPIC_KIND } from "@/lib/dojo/muscleCards/network";
import type { TopicContentRecord } from "@/lib/dojo/muscleCards/content";

/** 按摩主題的教材內容：從 Notion 讀出來顯示，教材文字不在程式裡。展開時才讀。 */
export default function TopicTextbook({ id, defaultOpen }: { id: string; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [content, setContent] = useState<TopicContentRecord | null | undefined>(undefined);
  const [error, setError] = useState("");
  const { images, error: imageError } = useTextbookImages(open ? { kind: TOPIC_KIND, id } : null, open ? 1 : 0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    muscleFetch<{ content: TopicContentRecord | null }>(`/api/dojo/muscles/content?topic=${encodeURIComponent(id)}`)
      .then((r) => { if (live) setContent(r.content); })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [open, id]);
  return <details className="muscle-topic-textbook" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
    <summary>教材內容</summary>
    {error && <p role="alert">教材內容暫時讀不到：{error}</p>}
    {content === undefined && !error && <p className="muscle-muted">讀取中…</p>}
    {content === null && <p className="muscle-muted">這個主題的教材內容還沒有匯入。</p>}
    {content && <><MarkdownBlock markdown={content.markdown} /><p className="muscle-source">出處：{content.source}</p></>}
    <TextbookImages images={images} layers={["主題內容"]} error={imageError} loading={open} />
  </details>;
}
