import Image from "next/image";
import { cn } from "@/lib/utils";

interface RMTLogoProps {
  /** Show just the icon badge — for collapsed sidebar or favicon-like usage */
  collapsed?: boolean;
  /** Extra classes on the root wrapper */
  className?: string;
  /** Size of the icon badge in px (default 48) */
  iconSize?: number;
}

/**
 * Royal Mountain Travel — brand logo
 *
 * Usage:
 *   <RMTLogo />                  → icon badge  (header / expanded sidebar)
 *   <RMTLogo collapsed />        → icon badge only (collapsed sidebar)
 *   <RMTLogo iconSize={28} />    → smaller variant
 */
export function RMTLogo({
  collapsed = true,
  className,
  iconSize = 48,
}: RMTLogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      {/* ── Icon badge ── */}
      <LogoBadge size={iconSize} />

    </div>
  );
}

/* ─────────────────────────────────────────────
   Icon badge — renders the PNG logo from
   /public/pdf-assets/header-logo-left.png.
   Can also be imported standalone if needed.
───────────────────────────────────────────── */
interface LogoBadgeProps {
  size?: number;
  className?: string;
}

export function LogoBadge({ size = 100, className }: LogoBadgeProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-center flex-shrink-0",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <Image
        src="/pdf-assets/header-logo-left.png"
        alt="Royal Mountain Travel logo"
        width={size}
        height={size}
        priority
        className="object-contain w-full h-full"
      />
    </div>
  );
}