import { FormHeading } from "@/components/submissions/form";
import Status from "@/components/submissions/status";

export const metadata = { title: "Message Status", robots: { index: false } };

export default function SubmissionStatusPage() {
  return <div className="mx-auto max-w-[44rem] px-4 py-7">
    <FormHeading title="Message Status" intro="Enter the reference number and private code you received when submitting." />
    <Status />
  </div>;
}
