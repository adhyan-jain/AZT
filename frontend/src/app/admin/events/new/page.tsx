"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/admin/page-parts";
import { buttonClass } from "@/components/ui/button";
import DetailsForm from "../details-form";

export default function NewEvent() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="नया कार्यक्रम">
        <Link href="/admin/events" className={buttonClass("secondary")}>कार्यक्रम की सूची</Link>
      </PageHeader>
      <DetailsForm onSave={({ id }) => router.push(`/admin/events/${id}?created=1`)} />
    </>
  );
}
