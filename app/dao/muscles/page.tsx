import { Suspense } from "react";
import MuscleNetwork from "@/app/components/muscles/MuscleNetwork";

export default function MuscleNetworkPage() {
  return <Suspense fallback={<div className="dao-empty">正在讀取…</div>}>
    <MuscleNetwork />
  </Suspense>;
}
