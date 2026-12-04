"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Daily = { id: string; title: string; capturedAt: string; platform: string; quotes: string[]; tags: string[]; lede: string; reason: string };

const KEY = "forage-daily-skip";
function skippedToday(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || "null") as { day?: string; ids?: string[] } | null;
    return saved?.day === new Date().toDateString() && Array.isArray(saved.ids) ? saved.ids : [];
  } catch { return []; }
}

/** 今天頁的「今日一拾」：每天從沉睡的野採裡帶出一則，可以去淬鍊、打開素材，或換一則。沒有沉睡的採集時不顯示。 */
export default function ForageDailyCard() {
  const [daily, setDaily] = useState<Daily | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (skip: string[]) => {
    try {
      const response = await fetch("/api/dojo/forage-glance?daily=1" + (skip.length ? "&skip=" + encodeURIComponent(skip.join(",")) : ""), { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      setDaily(response.ok ? body.daily ?? null : null);
    } catch { setDaily(null); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(skippedToday()), 0); return () => window.clearTimeout(timer); }, [load]);

  if (!daily) return null;
  const face = daily.quotes[0] || daily.lede;

  async function another() {
    if (!daily) return;
    setBusy(true);
    const ids = [...skippedToday(), daily.id];
    try { window.localStorage.setItem(KEY, JSON.stringify({ day: new Date().toDateString(), ids })); } catch { /* Skipping still works for this visit. */ }
    await load(ids);
    setBusy(false);
  }

  return <section className="ritual-card forage-daily" aria-labelledby="forage-daily-title">
    <span className="eyebrow">野採・今日一拾</span>
    <h2 id="forage-daily-title">{new Date(daily.capturedAt).toLocaleDateString("zh-TW")} 收下的這一則</h2>
    {face && <blockquote>{face}</blockquote>}
    <p className="forage-daily-title">{daily.title}{daily.platform ? `　${daily.platform}` : ""}</p>
    {daily.tags.length > 0 && <p className="forage-daily-tags">{daily.tags.map(tag => <span key={tag}>#{tag}</span>)}</p>}
    {daily.reason && <p className="forage-daily-reason"><b>當時想留的原因</b>{daily.reason}</p>}
    <div className="forage-daily-actions">
      <Link href={`/forage/refine?captures=${encodeURIComponent(daily.id)}`}>去淬鍊</Link>
      <Link href={`/forage/captures?captureId=${encodeURIComponent(daily.id)}`}>打開素材</Link>
      <button type="button" disabled={busy} onClick={() => void another()}>換一則</button>
    </div>
  </section>;
}
