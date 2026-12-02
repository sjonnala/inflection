import type { ButtonHTMLAttributes } from "react";

type Variant = "default" | "primary" | "ghost";
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "md" | "sm";
}

export function Button({ variant = "default", size = "md", className, type = "button", ...rest }: ButtonProps) {
  const cls = ["btn", variant !== "default" ? `btn--${variant}` : "", size === "sm" ? "btn--sm" : "", className ?? ""].filter(Boolean).join(" ");
  return <button type={type} className={cls} {...rest} />;
}
