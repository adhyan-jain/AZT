import SubmissionForm, { FormHeading } from "@/components/submissions/form";
import { copy } from "@/lib/submissions";

export const metadata = { title: copy.ADVERTISING.heading };

export default function AdvertisePage() {
  return <div className="page-wrap public-page">
    <FormHeading title={copy.ADVERTISING.heading} intro={copy.ADVERTISING.intro} />
    <SubmissionForm mode="ADVERTISING" />
  </div>;
}
