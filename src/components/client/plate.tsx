import { cn } from "@/lib/utils";

/**
 * Госномер в виде настоящей казахстанской номерной пластины:
 * слева флаг и «KZ», по центру номер, справа код региона.
 */
export function PlateBadge({ display, size = "md", className }: { display: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const parts = display.split(" ");
  const isKz = parts.length === 3 && /^\d{3}$/.test(parts[0]) && /^\d{2}$/.test(parts[2]);
  const sizes = {
    sm: "h-8 text-base gap-1.5 pl-1 pr-2",
    md: "h-11 text-xl gap-2 pl-1.5 pr-3",
    lg: "h-14 text-[28px] gap-2.5 pl-2 pr-4",
  }[size];

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-[10px] border-2 border-ink bg-white font-display font-semibold leading-none tracking-wider text-ink shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]",
        sizes,
        className,
      )}
      aria-label={display}
    >
      {isKz ? (
        <>
          <KzFlag size={size} />
          <span>
            {parts[0]} {parts[1]}
          </span>
          <span className="ml-0.5 self-stretch border-l-2 border-ink pl-2 flex items-center">{parts[2]}</span>
        </>
      ) : (
        <span className="pl-1.5">{display}</span>
      )}
    </span>
  );
}

function KzFlag({ size }: { size: "sm" | "md" | "lg" }) {
  const h = { sm: "h-6 w-5", md: "h-8 w-6", lg: "h-10 w-8" }[size];
  return (
    <span className={cn("flex flex-col items-center justify-between rounded-[5px] bg-[#00AFCA] py-0.5", h)} aria-hidden>
      <svg viewBox="0 0 20 20" className="w-[70%]">
        <circle cx="10" cy="10" r="4.2" fill="#FEC50C" />
        {Array.from({ length: 16 }, (_, i) => {
          const a = (i * Math.PI) / 8;
          return (
            <line
              key={i}
              x1={10 + Math.cos(a) * 5.4}
              y1={10 + Math.sin(a) * 5.4}
              x2={10 + Math.cos(a) * 8}
              y2={10 + Math.sin(a) * 8}
              stroke="#FEC50C"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <span className="font-sans text-[0.42em] font-bold tracking-normal text-white">KZ</span>
    </span>
  );
}
