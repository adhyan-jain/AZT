import { publicMetadata } from "@/lib/metadata";
import SubmissionForm, { FormHeading } from "@/components/submissions/form";
import { copy } from "@/lib/submissions";

export const metadata = publicMetadata("/submit", copy.NEWS.heading);

export default function SubmitPage() {
  return <div className="mx-auto max-w-[44rem] px-4 py-7">
    <FormHeading title={copy.NEWS.heading} intro={copy.NEWS.intro} />
    <SubmissionForm mode="NEWS" />
  </div>;
}
