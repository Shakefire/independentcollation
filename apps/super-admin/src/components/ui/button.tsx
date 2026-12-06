import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const styles: Record<Variant, string> = {
  primary:
    "bg-pine text-white hover:bg-[#183c2e] disabled:bg-pine/50",
  secondary:
    "border border-line bg-white text-ink hover:bg-pine-soft disabled:opacity-50",
  danger:
    "bg-danger text-white hover:bg-[#8f1c13] disabled:bg-danger/50",
  ghost: "text-pine hover:bg-pine-soft disabled:opacity-50",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${styles[variant]} ${className}`}
      {...props}
    />
  );
}
