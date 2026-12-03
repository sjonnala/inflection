// GS-805: the Copy blind invite link button. The link carries only the dossier's codename slug and an optional role
// (?blind=summit-study-systems&role=turnaround_cfo), so it is as spoiler-free as the screen: no real name, id or year.
import { useState } from "react";
import { Button } from "../components/ui/Button";
import { blindInviteUrl } from "../domain/blindLink";
import type { RoleId } from "../domain/character";

/** The current page URL (host and base path kept), or the live site when no window exists (never in the browser). */
const pageUrl = (): string => (typeof window !== "undefined" ? window.location.href : "https://sjonnala.github.io/inflection/");

export function CopyInviteButton({ alias, roleId, testId, codename }: { alias: string; roleId: RoleId | null; testId: string; codename: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const url = blindInviteUrl(pageUrl(), alias, roleId);
  const copy = (): void => {
    const clip = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clip) {
      setState("manual");
      return;
    }
    void clip.writeText(url).then(() => setState("copied"), () => setState("manual"));
  };
  return (
    <span className="stack blind-invite">
      <Button size="sm" variant="ghost" onClick={copy} aria-label={`Copy blind invite link for ${codename}`} data-testid={testId} data-invite={url}>
        {state === "copied" ? "Invite link copied" : "Copy blind invite link"}
      </Button>
      {state === "manual" && <code className="blind-invite__url mono" data-testid={`${testId}-url`}>{url}</code>}
    </span>
  );
}
