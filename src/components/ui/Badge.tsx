import type { ReactNode } from "react";

export function Badge({ tone, children }: { tone?: "radical" | "danger" | "ok"; children: ReactNode }) {
  return <span className={tone ? `badge badge--${tone}` : "badge"}>{children}</span>;
}

export function RadicalBadge() {
  return <Badge tone="radical">Radical bet</Badge>;
}
