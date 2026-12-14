import type { Metadata } from "next"

import { AdsDashboard } from "@/features/ads/ads-dashboard"

export const metadata: Metadata = {
  title: "Ad Studio",
}

export default function AdsPage() {
  return <AdsDashboard />
}
