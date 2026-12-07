// GS-806: a print-only sheet. Pressing its button mounts the sheet into document.body, marks <html> with gs-print so
// print.css hides everything else, and opens the browser's print dialog. The sheet unmounts when printing ends
// (afterprint), so a normal Ctrl+P of the app is never affected and nothing extra shows on screen.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";

export const PRINT_CLASS = "gs-print";

export interface PrintActionProps {
  /** Visible button label, e.g. "Print student handout". */
  label: string;
  /** Accessible name of the sheet region. */
  sheetLabel: string;
  testId: string;
  /** Builds the sheet only when the button is pressed, so its content reflects the state at that moment. */
  render: () => ReactNode;
  disabled?: boolean;
  title?: string;
}

export function PrintAction({ label, sheetLabel, testId, render, disabled, title }: PrintActionProps) {
  const [sheet, setSheet] = useState<ReactNode | null>(null);
  useEffect(() => {
    if (sheet === null) return undefined;
    const root = document.documentElement;
    const done = (): void => {
      root.classList.remove(PRINT_CLASS);
      setSheet(null);
    };
    root.classList.add(PRINT_CLASS);
    window.addEventListener("afterprint", done);
    if (typeof window.print === "function") window.print();
    return () => {
      window.removeEventListener("afterprint", done);
      root.classList.remove(PRINT_CLASS);
    };
  }, [sheet]);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setSheet(render())} disabled={disabled} title={title} data-testid={testId}>{label}</Button>
      {sheet !== null && createPortal(<article className="print-sheet" aria-label={sheetLabel} data-testid={`${testId}-sheet`}>{sheet}</article>, document.body)}
    </>
  );
}
