import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from "react";

const baseClasses =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-(--sp-line) bg-(--sp-card) px-2.5 py-1 text-[10px] font-semibold text-(--sp-strong) shadow-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4] motion-reduce:transition-none";
const hoverClasses =
  "hover:border-[#38445c] hover:bg-(--sp-sunken) active:border-[#46546e]";

export function StatusActionButton({
  children,
  className = "",
  animateOnHover = true,
  ...buttonProps
}: {
  children: ReactNode;
  className?: string;
  animateOnHover?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">) {
  return (
    <button
      type="button"
      className={`${baseClasses} ${animateOnHover ? hoverClasses : ""} ${className}`}
      {...buttonProps}
    >
      {children}
    </button>
  );
}

export function StatusActionLink({
  children,
  className = "",
  ...linkProps
}: {
  children: ReactNode;
  className?: string;
} & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      className={`${baseClasses} ${hoverClasses} no-underline ${className}`}
      {...linkProps}
    >
      {children}
    </a>
  );
}
