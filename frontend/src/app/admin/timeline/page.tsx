import { PageHeader } from "@/components/admin/page-parts";
import { RecordsDesk } from "@/components/admin/site-records";

export default function Page() {
  return <>
    <PageHeader title="Achievements and team" />
    <RecordsDesk sections={["timeline", "team"]} />
  </>;
}
