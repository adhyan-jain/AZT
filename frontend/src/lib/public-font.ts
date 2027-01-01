import { Anek_Devanagari } from "next/font/google";

export const publicFont = Anek_Devanagari({
  subsets: ["devanagari", "latin"],
  weight: "variable",
  axes: ["wdth"],
  variable: "--font-anek",
  display: "swap",
});
