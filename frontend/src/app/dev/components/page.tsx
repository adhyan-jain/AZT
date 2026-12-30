import { notFound } from "next/navigation";
import Gallery from "./Gallery";

/** Component states for visual checks. Development server only. */
export default function ComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Gallery />;
}
