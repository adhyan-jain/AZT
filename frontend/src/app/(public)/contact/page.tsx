import { publicMetadata } from "@/lib/metadata";
import { ArrowRight, MessageCircle } from "lucide-react";
import Link from "next/link";
import { Divider } from "@/components/azt/heading";
import SubmissionForm, { FormHeading } from "@/components/submissions/form";
import { buttonClass } from "@/components/ui/button";
import { advertise, correction, submitNews } from "@/lib/nav";
import { copy } from "@/lib/submissions";

export const metadata = publicMetadata("/contact", "Contact Us");

const routes = [
  { ...submitNews, text: "कार्यक्रम, सूचना या तस्वीर" },
  { ...correction, text: "नाम, तारीख या जगह की गलती" },
  { ...advertise, text: "पूरा पृष्ठ, आधा, चौथाई या पट्टी" },
];

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ kind?: string | string[]; reference?: string }> }) {
  const { kind, reference } = await searchParams;
  const listing = kind === "listing";
  const email = process.env.AZT_CONTACT_EMAIL;
  const phone = process.env.AZT_CONTACT_PHONE;
  const whatsapp = process.env.AZT_CONTACT_WHATSAPP;
  if (listing) return <div className="mx-auto max-w-[44rem] px-4 py-7">
    <FormHeading title={copy.LISTING.heading} intro={copy.LISTING.intro} />
    <SubmissionForm mode="LISTING" listingReference={typeof reference === "string" ? reference.slice(0, 150) : undefined} />
  </div>;

  return <div className="mx-auto max-w-[56rem] px-4 py-7">
    <FormHeading title="Contact Us" intro="जिस काम के लिए बात करनी है, उसे चुनें।" />
    {(email || phone || whatsapp) && <section aria-label="संपर्क का विवरण" className="mb-6 grid gap-6 border-t-2 border-charcoal py-5 sm:grid-cols-2">
      {whatsapp && <div>
        <h2 className="font-bold text-newspaper-red">WhatsApp</h2>
        <p dir="ltr" className="mb-2 text-headline-story font-bold">{whatsapp}</p>
        <a href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`} className={buttonClass()}>
          <MessageCircle aria-hidden className="size-5" /> WhatsApp पर लिखें
        </a>
      </div>}
      {(phone || email) && <div>
        <h2 className="font-bold text-newspaper-red">{phone && email ? "फ़ोन और ईमेल" : phone ? "फ़ोन" : "ईमेल"}</h2>
        {phone && <p><a href={`tel:${phone}`} className="inline-flex min-h-11 items-center text-headline-story underline" dir="ltr">{phone}</a></p>}
        {email && <p><a href={`mailto:${email}`} className="inline-flex min-h-11 items-center underline" dir="ltr">{email}</a></p>}
      </div>}
    </section>}
    <Divider />
    <ul className="mb-8 divide-y divide-border-dark">
      {routes.map((item) => <li key={item.href}>
        <Link href={item.href} className="block py-3 underline-offset-4 hover:underline">
          <span className="block font-heading text-section">{item.label}</span>
          <span className="flex items-center gap-1 text-charcoal-light">{item.text}<ArrowRight aria-hidden className="size-4" /></span>
        </Link>
      </li>)}
    </ul>
    <section className="max-w-[42rem] border-t-2 border-charcoal pt-5">
      <h2 className="mb-5 font-heading text-section">Send a Message</h2>
      <SubmissionForm mode="CONTACT" />
    </section>
  </div>;
}
