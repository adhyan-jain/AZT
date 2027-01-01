import { PageHeader } from "@/components/admin/page-parts";
import { RecordsDesk } from "@/components/admin/site-records";

export default function Page() {
  return <>
    <PageHeader title="Topics and tags" />
    <RecordsDesk sections={["collections", "tags"]} />
  </>;
}
