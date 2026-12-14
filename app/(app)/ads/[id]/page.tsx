import type { Metadata } from "next"

import { AdWorkspace } from "@/features/ads/ad-workspace"

export const metadata: Metadata = {
  title: "Ad Studio — Campaign",
}

export default async function AdProjectPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <AdWorkspace projectId={id} />
}
