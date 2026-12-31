import { redirect } from "next/navigation";

export default function LocalitiesRedirect() {
  redirect("/subjects?kind=PLACE");
}
