"use client"

import { PlatformShell } from "@/components/platform/shell"
import { MyWorkReal } from "@/components/portal/my-work-real"
import { PortalEmpty } from "@/components/portal/states"

// Real My Work for company roles. The Backend returns only what this person may see (mine=true).
export default function PortalMyWorkPage() {
  return (
    <PlatformShell expect={["admin", "employee", "superadmin"]} route="/portal/my-work" titleKey="nav.myWork">
      {({ session, identity }) => {
        if (!identity.tenantId) return <PortalEmpty titleKey="emp.noMembership.title" hintKey="emp.noMembership.hint" />
        return <MyWorkReal accessToken={session.accessToken} tenantId={identity.tenantId} />
      }}
    </PlatformShell>
  )
}
