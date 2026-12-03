import Link from "next/link";

interface RestoventLogoProps {
  href?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<RestoventLogoProps["size"]>, string> = {
  sm: "h-6 sm:h-7",
  md: "h-8 sm:h-10",
  lg: "h-10 sm:h-12",
};

export function RestoventLogo({
  href,
  size = "md",
  className = "",
}: RestoventLogoProps) {
  const content = (
    <span
      style={{ backgroundColor: "#ffffff" }}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg px-1 py-0.5 ${className}`}
    >
      <img
        src="/restovent-logo.png"
        alt="Restovent"
        width={322}
        height={111}
        className={`block ${SIZE_CLASSES[size]} w-auto shrink-0 object-contain select-none`}
      />
    </span>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex shrink-0 items-center">
        {content}
      </Link>
    );
  }

  return content;
}
