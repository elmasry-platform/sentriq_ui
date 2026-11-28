import { DemoBanner } from "@/components/sentriq/demo-banner"

/** Every /demo page carries the banner. /demo is sample data only and never links into /app. */
export default function DemoLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div data-sentriq-area="demo"><DemoBanner />{children}</div>
}
