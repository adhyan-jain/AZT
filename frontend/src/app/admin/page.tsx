import { redirect } from "next/navigation";

/** The editorial queue is the admin home. */
export default function AdminHome() {
  redirect("/admin/articles");
}
