import { highlightSegments } from "@/lib/search-highlight";

export default function Highlight({ text, terms }: { text: string; terms: string[] }) {
  return highlightSegments(text, terms).map((part, index) => part.hit ? <mark key={index}>{part.text}</mark> : part.text);
}
