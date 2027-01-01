import { publicMetadata } from "@/lib/public-metadata";
import SubmissionForm, { FormHeading } from "@/components/submissions/form";
import { copy } from "@/lib/submissions";

export function generateMetadata() {
  return publicMetadata("/submit", copy.NEWS.heading);
}

export default function SubmitPage() {
  return <div className="page-wrap public-page">
    <FormHeading title={copy.NEWS.heading} intro={copy.NEWS.intro} />
    <SubmissionForm mode="NEWS" />
  </div>;
}
