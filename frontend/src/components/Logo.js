import Link from "next/link";

export function Logo({ compact = false, href = "/" }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 shrink-0" data-testid="brand-logo">
      <img src="/logo-mark.png" alt="Apna E-School" className="w-9 h-9 rounded-lg object-contain" />
      {!compact && (
        <span className="leading-tight">
          <span className="block font-heading font-extrabold text-[17px] tracking-tight">Apna E-School<sup className="text-[8px] ml-0.5">TM</sup></span>
          <span className="block text-[11px] text-grey">Padho kahi bhi, kabhi bhi</span>
        </span>
      )}
    </Link>
  );
}
