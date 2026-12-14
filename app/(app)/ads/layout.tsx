import { AdsSidebar } from "@/components/layout/ads-sidebar"

export default function AdsLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <div className="ads-studio-theme flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <AdsSidebar />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-3 md:px-6 md:py-4">
        {children}
      </main>
    </div>
  )
}
