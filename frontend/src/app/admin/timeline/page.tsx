import { PageHeader } from "@/components/admin/page-parts";
import { RecordsDesk } from "@/components/admin/site-records";

export default function Page() {
  return <>
    <PageHeader title="उपलब्धियाँ और टीम" />
    <RecordsDesk sections={["timeline", "team"]} />
  </>;
}
