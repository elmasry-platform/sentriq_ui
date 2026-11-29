import type { Metadata } from "next"
import { DemoBanner } from "@/components/sentriq/demo-banner"

export const metadata: Metadata = {
  title: {
    default: "Workspace",
    template: "%s · SENTRIQ Workspace",
  },
}

export default function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div data-sentriq-area="workspace"><DemoBanner variant="app" />{children}</div>
}
