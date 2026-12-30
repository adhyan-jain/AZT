import { permanentRedirect } from "next/navigation";

/** The old leadership profiles were placeholder people; keep their links working. */
export default function LegacyProfile() {
  permanentRedirect("/about");
}
