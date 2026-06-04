
export function MobileLogo() {
  return (
    <div className="flex justify-center mb-3 lg:hidden">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md">
        <svg width="24" height="24" viewBox="0 0 60 60" fill="none">
          <polygon
            points="30,7 6,50 54,50"
            fill="none"
            stroke="white"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polygon points="46,27 36,50 56,50" fill="white" opacity="0.55" />
          <circle cx="49" cy="14" r="5" fill="white" opacity="0.9" />
        </svg>
      </div>
    </div>
  );
}
