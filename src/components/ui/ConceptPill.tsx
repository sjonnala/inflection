import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { conceptUrl, getConcept } from "../../domain/kb";
import { useActions } from "../../app/useGameStore";

/** Gap kept between the popover and the viewport edge, and between the popover and its pill. */
const EDGE = 12;
const GAP = 6;

interface Box {
  width: number;
  height: number;
}
interface Anchor {
  top: number;
  bottom: number;
  left: number;
}

/**
 * Viewport-clamped position for the popover: above the pill when it fits, otherwise below; the left edge follows the
 * pill but never crosses either side of the viewport. Pure, so the clamping is unit-testable.
 */
export function placePopover(anchor: Anchor, box: Box, viewport: Box): { top: number; left: number } {
  const maxLeft = Math.max(EDGE, viewport.width - EDGE - box.width);
  const left = Math.min(Math.max(anchor.left, EDGE), maxLeft);
  const above = anchor.top - GAP - box.height;
  const below = anchor.bottom + GAP;
  let top = above >= EDGE ? above : below;
  const maxTop = Math.max(EDGE, viewport.height - EDGE - box.height);
  top = Math.min(Math.max(top, EDGE), maxTop);
  return { top: Math.round(top), left: Math.round(left) };
}

/**
 * Concept ID pill; the popover gives the rule of thumb and a link into mba-business-os.
 * QA fix 6: the pill is never rendered inside another button (Move Cards use a container, not a button).
 * GS-404: Escape closes an open popover from anywhere on the page and returns focus to its pill. The listener runs in
 * the capture phase and stops the event, so Escape closes the innermost layer (the popover) before a drawer or modal.
 * GS-501: the open popover is portaled into document.body with position: fixed and the --z-popover layer, so no
 * sibling card's stacking context can paint over it (PR #4 browser QA: Netflix N11 covered N1's popover). It is
 * placed from the pill's getBoundingClientRect(), clamped to the viewport, and follows the pill on scroll and resize.
 * A pointer press outside both the pill and the popover closes it.
 * GS-701: opening the popover calls the store's reviewConcept (CONCEPT_REVIEWED event, REVIEW_CONCEPT command).
 */
export function ConceptPill({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popId = useId();
  const c = getConcept(id);
  const { reviewConcept } = useActions();

  const reposition = useCallback((): void => {
    const t = trigger.current;
    const p = pop.current;
    if (!t || !p) return;
    const r = t.getBoundingClientRect();
    // offsetWidth/Height ignore the entry animation's scale, so the clamp uses the settled size.
    const box = { width: p.offsetWidth, height: p.offsetHeight };
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    setPos(placePopover({ top: r.top, bottom: r.bottom, left: r.left }, box, { width: vw, height: vh }));
  }, []);

  useLayoutEffect(() => {
    if (open) reposition();
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    const onPointer = (e: PointerEvent): void => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (trigger.current?.contains(target) || pop.current?.contains(target)) return;
      setOpen(false);
    };
    const onMove = (): void => reposition();
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open, reposition]);

  const popover = open && c
    ? createPortal(
      <span
        id={popId}
        ref={pop}
        role="dialog"
        aria-label={c.title}
        className="popover enter"
        style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: "hidden" }}
        data-testid="concept-popover"
      >
        <span className="eyebrow">{c.courseCode} · {c.pillarName}</span>
        <strong className="popover__title">{c.title}</strong>
        <span className="muted popover__body">{c.ruleOfThumb}</span>
        <a href={conceptUrl(id)} target="_blank" rel="noreferrer">Open in mba-business-os</a>
      </span>,
      document.body,
    )
    : null;

  return (
    <span className="pill">
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={popId} onClick={() => { setPos(null); if (!open) reviewConcept(id); setOpen(!open); }}>
        {id}
      </button>
      {popover}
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
