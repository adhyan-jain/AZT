import Link from "next/link";
import { site } from "@/lib/nav";

export default function Masthead() {
  return (
    <div className="border-b-2 border-charcoal py-3 text-center md:py-5">
      <Link href="/" className="inline-block font-heading text-[2.25rem] leading-[1.4] text-newspaper-red [-webkit-text-stroke:0.8px_currentColor] md:text-masthead md:[-webkit-text-stroke:1.2px_currentColor]">
        {site.name}
      </Link>
    </div>
  );
}
