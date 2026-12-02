import { useEffect, type ReactNode } from "react";

function useEscape(onClose: () => void): void {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
}

/** Right-hand drawer over a 64% Obsidian scrim; the screen behind stays rendered and visible. */
export function Drawer({ label, onClose, children, className }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  useEscape(onClose);
  return (
    <>
      <div className="scrim" data-testid="scrim" onClick={onClose} />
      <aside className={className ? `drawer ${className}` : "drawer"} role="dialog" aria-modal="true" aria-label={label}>{children}</aside>
    </>
  );
}

export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEscape(onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal-wrap">
        <section className="modal" role="dialog" aria-modal="true" aria-label={label}>{children}</section>
      </div>
    </>
  );
}
