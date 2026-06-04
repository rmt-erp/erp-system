import { cn } from "@/lib/utils";

interface RMTLogoProps {
  /** Show just the icon badge — for collapsed sidebar or favicon-like usage */
  collapsed?: boolean;
  /** Extra classes on the root wrapper */
  className?: string;
  /** Size of the icon badge in px (default 36) */
  iconSize?: number;
}

/**
 * Royal Mountain Travel — brand logo
 *
 * Usage:
 *   <RMTLogo />                  → icon + full text  (header / expanded sidebar)
 *   <RMTLogo collapsed />        → icon badge only   (collapsed sidebar)
 *   <RMTLogo iconSize={28} />    → smaller variant
 */
export function RMTLogo({
  collapsed = true,
  className,
  iconSize = 20,
}: RMTLogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      {/* ── Icon badge ── */}
      <LogoBadge size={iconSize} />

      {/* ── Wordmark — hidden when collapsed ── */}
      {!collapsed && (
        <div className="flex flex-col leading-none">
          <span
            className="text-[0.95rem] font-bold tracking-tight text-foreground"
            style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
          >
            Royal Mountain
          </span>
          <span className="text-[0.65rem] font-medium uppercase tracking-[0.14em] text-muted-foreground mt-0.5">
            Travel ERP
          </span>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Icon badge — the navy square with mountain SVG
   Can also be imported standalone if needed
───────────────────────────────────────────── */
interface LogoBadgeProps {
  size?: number;
  className?: string;
}

export function LogoBadge({ size = 36, className }: LogoBadgeProps) {
  const radius = Math.round(size * 0.22); // scales border-radius with size
  const svgPad = Math.round(size * 0.18); // inner padding for the SVG

  return (
    <div
      className={cn(
        "flex items-center justify-center flex-shrink-0 shadow-sm",
        className,
      )}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: "#1a2f6e",
      }}
    >
      <MountainSvg size={size - svgPad} />
    </div>
  );
}

/* ─────────────────────────────────────────────
   Raw mountain SVG mark
   Stroke + fill colours are white so it works on
   any dark background, or pass className to override
───────────────────────────────────────────── */
interface MountainSvgProps {
  size?: number;
  className?: string;
}

export function MountainSvg({ size = 22, className }: MountainSvgProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Royal Mountain Travel logo mark"
    >
      {/* Main peak — outline */}
      <polygon
        points="20,4 2,36 38,36"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Snow cap */}
      <polygon points="20,4 13,18 27,18" fill="white" opacity="0.25" />
      {/* Right shoulder peak */}
      <polygon points="31,18 24,36 38,36" fill="white" opacity="0.30" />
      {/* Sun circle */}
      <circle cx="33" cy="9" r="3.2" fill="white" opacity="0.88" />
      {/* Sun rays */}
      <line
        x1="33"
        y1="4.2"
        x2="33"
        y2="2.8"
        stroke="white"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.6"
      />
      <line
        x1="37"
        y1="5.8"
        x2="38.1"
        y2="4.7"
        stroke="white"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.6"
      />
      <line
        x1="38.5"
        y1="9"
        x2="40"
        y2="9"
        stroke="white"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.6"
      />
      <line
        x1="37"
        y1="12.2"
        x2="38.1"
        y2="13.3"
        stroke="white"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  );
}
