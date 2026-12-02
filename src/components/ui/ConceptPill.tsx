import { useId, useState } from "react";
import { conceptUrl, getConcept } from "../../domain/kb";

/** Concept ID pill; the popover gives the rule of thumb and a link into mba-business-os. */
export function ConceptPill({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const popId = useId();
  const c = getConcept(id);
  return (
    <span className="pill">
      <button type="button" aria-expanded={open} aria-controls={popId} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        {id}
      </button>
      {open && c && (
        <span id={popId} role="dialog" className="popover enter" onClick={(e) => e.stopPropagation()}>
          <span className="eyebrow">{c.courseCode} · {c.pillarName}</span>
          <strong style={{ display: "block", margin: "4px 0" }}>{c.title}</strong>
          <span className="muted" style={{ display: "block" }}>{c.ruleOfThumb}</span>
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
