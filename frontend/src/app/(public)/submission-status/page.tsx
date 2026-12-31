import { FormHeading } from "@/components/submissions/form";
import Status from "@/components/submissions/status";

export const metadata = { title: "संदेश की स्थिति", robots: { index: false } };

export default function SubmissionStatusPage() {
  return <div className="mx-auto max-w-[44rem] px-4 py-7">
    <FormHeading title="संदेश की स्थिति" intro="भेजते समय मिली संदर्भ संख्या और निजी कोड लिखें।" />
    <Status />
  </div>;
}
