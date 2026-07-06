import { Metadata } from "next";
import Link from "next/link";
import { directoryPdfs } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "Directory",
  description: "ऑल ज़ोन टाइम्स की contact directories and PDF issues",
};

export default function DirectoryPage() {
  const offices = [
    {
      id: 1,
      city: "Delhi",
      address: "Connaught Place, New Delhi - 110001",
      phone: "+91-11-23456789",
      email: "delhi@allzonetimes.com",
    },
    {
      id: 2,
      city: "Noida",
      address: "Sector 62, Noida - 201309",
      phone: "+91-120-2345678",
      email: "noida@allzonetimes.com",
    },
    {
      id: 3,
      city: "Gurugram",
      address: "Cyber City, Gurugram - 122002",
      phone: "+91-124-2345678",
      email: "gurugram@allzonetimes.com",
    },
    {
      id: 4,
      city: "Ghaziabad",
      address: "Vaishali, Ghaziabad - 201010",
      phone: "+91-120-3345678",
      email: "ghaziabad@allzonetimes.com",
    },
    {
      id: 5,
      city: "Faridabad",
      address: "NIT, Faridabad - 121001",
      phone: "+91-129-2345678",
      email: "faridabad@allzonetimes.com",
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Page Header */}
      <section className="mb-8">
        <h1 className="text-4xl font-bold text-newspaper-red mb-2">
          Directory
        </h1>
        <p className="text-muted">
          ऑफिस संपर्क के साथ newspaper-launched PDF directories और Digital Paper
          listings.
        </p>
      </section>

      <hr className="newspaper-divider" />

      <section className="py-8">
        <h2 className="text-2xl font-bold text-charcoal mb-4">
          Office & Contacts
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border-2 border-newspaper-red p-6 rounded-lg">
            <h3 className="text-xl font-bold text-newspaper-red mb-4">
              Head Office - Delhi
            </h3>
            <div className="space-y-3 text-sm sm:text-base">
              <p className="flex items-start gap-3">
                <span className="text-newspaper-red font-bold mt-1">📍</span>
                <span>Connaught Place, New Delhi - 110001</span>
              </p>
              <p className="flex items-center gap-3">
                <span className="text-newspaper-red font-bold">📞</span>
                <a
                  href="tel:+911412345678"
                  className="text-newspaper-red hover:underline"
                >
                  +91-11-23456789
                </a>
              </p>
              <p className="flex items-center gap-3">
                <span className="text-newspaper-red font-bold">✉</span>
                <a
                  href="mailto:delhi@allzonetimes.com"
                  className="text-newspaper-red hover:underline"
                >
                  delhi@allzonetimes.com
                </a>
              </p>
            </div>
          </div>

          <div className="bg-cream border border-border p-6 rounded-lg">
            <h3 className="text-lg font-bold text-charcoal mb-3">
              Newspaper PDFs
            </h3>
            <p className="text-sm text-muted mb-4">
              These are downloadable directories released by the newspaper
              company.
            </p>
            <div className="space-y-3">
              {directoryPdfs.map((pdf) => (
                <a
                  key={pdf.id}
                  href={pdf.pdfUrl}
                  className="block rounded-lg border border-border bg-white p-4 hover:border-newspaper-red transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-semibold text-charcoal">
                        {pdf.title}
                      </h4>
                      <p className="text-sm text-muted mt-1">{pdf.subtitle}</p>
                    </div>
                    <span className="text-xs font-semibold text-newspaper-red whitespace-nowrap">
                      Open Digital Paper
                    </span>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      <hr className="newspaper-divider" />

      {/* Regional Offices */}
      <section className="py-8">
        <h2 className="text-2xl font-bold text-charcoal mb-6">
          Regional Offices
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {offices.slice(1).map((office) => (
            <div
              key={office.id}
              className="bg-white border border-border p-4 hover:shadow-lg transition-shadow rounded-lg"
            >
              <h3 className="text-lg font-bold text-newspaper-red mb-3">
                {office.city}
              </h3>
              <div className="space-y-2 text-sm">
                <p className="flex items-start gap-2">
                  <span className="text-newspaper-red font-bold mt-0.5">
                    📍
                  </span>
                  <span>{office.address}</span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="text-newspaper-red font-bold">📞</span>
                  <a
                    href={`tel:${office.phone.replace(/[^0-9+]/g, "")}`}
                    className="text-newspaper-red hover:underline"
                  >
                    {office.phone}
                  </a>
                </p>
                <p className="flex items-center gap-2">
                  <span className="text-newspaper-red font-bold">✉</span>
                  <a
                    href={`mailto:${office.email}`}
                    className="text-newspaper-red hover:underline"
                  >
                    {office.email}
                  </a>
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <hr className="newspaper-divider" />

      {/* Contact Section */}
      <section className="py-8">
        <h2 className="text-2xl font-bold text-charcoal mb-4">Contact</h2>
        <div className="bg-cream border border-border p-6 rounded-lg">
          <p className="text-charcoal mb-4">
            किसी भी प्रश्न, सुझाव, directory request, या media inquiry के लिए
            हमसे संपर्क करें:
          </p>
          <div className="space-y-2">
            <p className="text-sm">
              <span className="font-bold">ईमेल:</span>{" "}
              <a
                href="mailto:info@allzonetimes.com"
                className="text-newspaper-red hover:underline"
              >
                info@allzonetimes.com
              </a>
            </p>
            <p className="text-sm">
              <span className="font-bold">टोल फ्री:</span>{" "}
              <a
                href="tel:+911412345678"
                className="text-newspaper-red hover:underline"
              >
                +91-141-2345678
              </a>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
