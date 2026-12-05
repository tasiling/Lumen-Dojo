"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RelatedCapture } from "@/lib/dojo/forageRelated";

/**
 * 相關的野採：依一段文字（剛寫完的覺察、這本書的筆記、正在看的素材）帶出以前收過的採集。
 * 只比對文字，不呼叫 AI。沒有相關的就不顯示。
 */
export default function RelatedCaptures({ text, excludeId, heading = "你收過的相關野採", limit = 3 }: { text: string; excludeId?: string; heading?: string; limit?: number }) {
  const [items, setItems] = useState<RelatedCapture[]>([]);
  const ready = text.trim().length >= 12;

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetch("/api/dojo/forage-glance", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "related", text: text.slice(0, 6000), excludeId, limit }) })
        .then(response => response.ok ? response.json() : { related: [] })
        .then(body => { if (active) setItems(Array.isArray(body.related) ? body.related : []); })
        .catch(() => { if (active) setItems([]); });
    }, 600);
    return () => { active = false; window.clearTimeout(timer); };
  }, [text, excludeId, limit, ready]);

  if (!ready || !items.length) return null;
  return <section className="related-captures" aria-label={heading}>
    <b>{heading}</b>
    <ul>
      {items.map(item => <li key={item.id}>
        {item.quote && <blockquote>{item.quote}</blockquote>}
        <span className="related-captures-title">{item.title}</span>
        <small>{item.why} · {new Date(item.capturedAt).toLocaleDateString("zh-TW")} 收下</small>
        <span className="related-captures-actions">
          <Link href={`/forage/captures?captureId=${encodeURIComponent(item.id)}`}>打開素材</Link>
          <Link href={`/forage/refine?captures=${encodeURIComponent(item.id)}`}>去淬鍊</Link>
        </span>
      </li>)}
    </ul>
  </section>;
}
