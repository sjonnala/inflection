import { useId, useLayoutEffect, useRef, useState } from "react";
import { conceptUrl, getConcept } from "../../domain/kb";

const EDGE = 12;

/**
 * Concept ID pill; the popover gives the rule of thumb and a link into mba-business-os.
 * QA fix 6: the popover is width-capped to the viewport and shifted left when it would cross the right edge,
 * and the pill is never rendered inside another button (Move Cards use a container, not a button).
 */
export function ConceptPill({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const pop = useRef<HTMLSpanElement>(null);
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
  return (
    <span className="pill">
      <button type="button" aria-expanded={open} aria-controls={popId} onClick={() => { setShift(0); setOpen((o) => !o); }}>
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
