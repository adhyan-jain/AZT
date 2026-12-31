import { PageHeader } from "@/components/admin/page-parts";
import { RecordsDesk } from "@/components/admin/site-records";

export default function Page() {
  return <>
    <PageHeader title="गैलरी और वीडियो" />
    <RecordsDesk sections={["galleries", "videos"]} />
  </>;
}
