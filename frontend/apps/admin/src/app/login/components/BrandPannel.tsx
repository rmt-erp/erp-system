
export function BrandPanel() {
  return (
    <div
      className="hidden lg:flex w-[42%] flex-shrink-0 flex-col items-center justify-center relative overflow-hidden px-12 py-16"
      style={{ backgroundColor: "#1a2f6e" }}
    >
      {/* Radial glow blobs */}
      <GlowBlobs />

      {/* Mountain silhouette background */}
      <MountainSilhouette />

      {/* Logo mark */}
      <LogoMark />

      {/* Brand name */}
      <h1
        className="relative z-10 text-white text-center text-[2rem] font-bold leading-[1.2] tracking-tight mb-3"
        style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
      >
        Royal Mountain
        <br />
        Travel
      </h1>

      {/* Tagline */}
      <p
        className="relative z-10 text-center text-[0.72rem] font-medium uppercase tracking-[0.18em]"
        style={{ color: "rgba(255,255,255,0.50)" }}
      >
        Enterprise Resource Planning
      </p>
    </div>
  );
}

function GlowBlobs() {
  return (
    <div className="pointer-events-none absolute inset-0">
      <div
        className="absolute left-[-10%] bottom-[8%] w-[55%] h-[55%] rounded-full blur-3xl"
        style={{ background: "rgba(100,149,237,0.14)" }}
      />
      <div
        className="absolute right-[-5%] top-[5%] w-[40%] h-[40%] rounded-full blur-2xl"
        style={{ background: "rgba(255,255,255,0.05)" }}
      />
    </div>
  );
}


function MountainSilhouette() {
  return (
    <div
      className="absolute bottom-0 left-0 right-0 pointer-events-none"
      style={{ opacity: 0.09 }}
    >
      <svg
        viewBox="0 0 800 260"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="none"
        className="w-full block"
      >
        <polygon
          points="0,260 140,90 260,170 390,30 530,155 640,75 760,150 800,110 800,260"
          fill="white"
        />
        <polygon points="390,30 480,155 300,155" fill="white" opacity="0.4" />
      </svg>
    </div>
  );
}

function LogoMark() {
  return (
    <div
      className="relative z-10 flex h-[108px] w-[108px] items-center justify-center rounded-[22px] mb-8 shadow-xl"
      style={{
        background: "rgba(255,255,255,0.08)",
        border: "1.5px solid rgba(255,255,255,0.16)",
        backdropFilter: "blur(10px)",
      }}
    >
      <MountainLogoSvg />
    </div>
  );
}

export function MountainLogoSvg({ size = 62 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 60 60"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Main peak outline */}
      <polygon
        points="30,7 6,50 54,50"
        fill="none"
        stroke="white"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Snow cap */}
      <polygon points="30,7 20,28 40,28" fill="white" opacity="0.22" />
      {/* Right sub-peak */}
      <polygon points="46,27 36,50 56,50" fill="white" opacity="0.28" />
      {/* Sun */}
      <circle cx="49" cy="14" r="4.5" fill="white" opacity="0.85" />
      {/* Sun rays */}
      <line
        x1="49"
        y1="7.5"
        x2="49"
        y2="5.5"
        stroke="white"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.6"
      />
      <line
        x1="54.5"
        y1="9.5"
        x2="56"
        y2="8"
        stroke="white"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.6"
      />
      <line
        x1="56.5"
        y1="14"
        x2="58.5"
        y2="14"
        stroke="white"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.6"
      />
      <line
        x1="54.5"
        y1="18.5"
        x2="56"
        y2="20"
        stroke="white"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  );
}
