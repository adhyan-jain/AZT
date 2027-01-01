import localFont from "next/font/local";

// Anek Devanagari (SIL Open Font License, see ../fonts/OFL.txt) with one change: the ascent and descent
// are set so letters sit in the middle of buttons and level with icons. The original leaves them 0.17em high.
export const publicFont = localFont({
  src: "../fonts/anek-devanagari.woff2",
  weight: "100 800",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
  variable: "--font-anek",
  display: "swap",
});
