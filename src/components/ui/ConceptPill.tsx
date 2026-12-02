import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { conceptUrl, getConcept } from "../../domain/kb";

const EDGE = 12;

/**
 * Concept ID pill; the popover gives the rule of thumb and a link into mba-business-os.
 * QA fix 6: the popover is width-capped to the viewport and shifted left when it would cross the right edge,
 * and the pill is never rendered inside another button (Move Cards use a container, not a button).
 * GS-404: Escape closes an open popover from anywhere on the page and returns focus to its pill. The listener runs in
 * the capture phase and stops the event, so Escape closes the innermost layer (the popover) before a drawer or modal.
 */
export function ConceptPill({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const pop = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popId = useId();
  const c = getConcept(id);
  useLayoutEffect(() => {
    if (!open || !pop.current) return;
    const r = pop.current.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    let dx = 0;
    if (r.right > vw - EDGE) dx = vw - EDGE - r.right;
    if (r.left + dx < EDGE) dx = EDGE - r.left;
    setShift(dx);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);
  return (
    <span className="pill">
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={popId} onClick={() => { setShift(0); setOpen((o) => !o); }}>
        {id}
      </button>
      {open && c && (
        <span id={popId} ref={pop} role="dialog" aria-label={c.title} className="popover enter" style={{ translate: `${shift}px 0` }} data-testid="concept-popover">
          <span className="eyebrow">{c.courseCode} · {c.pillarName}</span>
          <strong className="popover__title">{c.title}</strong>
          <span className="muted popover__body">{c.ruleOfThumb}</span>
          <a href={conceptUrl(id)} target="_blank" rel="noreferrer">Open in mba-business-os</a>
        </span>
      )}
    </span>
  );
}

export function ConceptPills({ ids }: { ids: readonly string[] }) {
  return (
    <span className="pills">
      {ids.map((id) => <ConceptPill key={id} id={id} />)}
    </span>
  );
}
