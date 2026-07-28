import Link from "next/link";
import { Metadata } from "next";
import { leadershipProfiles } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "About",
  description: "The All Zone Times newspaper story, journey, and leadership",
};

async function getAdminData() {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000"}/data/articles.json`,
      { next: { revalidate: 3600 } },
    );
    const data = await response.json();
    return data.admin;
  } catch (error) {
    console.error("Failed to fetch admin data:", error);
    return null;
  }
}

export default async function AboutPage() {
  const admin = await getAdminData();

  if (!admin) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="text-center py-12">
          <p className="text-muted text-lg">Unable to load data</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8">
      <nav className="text-sm text-muted mb-4">
        <Link href="/" className="hover:text-newspaper-red">
          ← Home
        </Link>
      </nav>
      <section className="mb-8">
        <h1 className="text-3xl sm:text-4xl font-bold text-newspaper-red mb-2">
          About
        </h1>
        <p className="text-muted text-sm sm:text-base">
          The story of All Zone Times, its newsroom values, and newspaper journey.
        </p>
      </section>

      <hr className="newspaper-divider" />

      <section className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-2xl sm:text-3xl font-bold text-charcoal">
            A newspaper built on local trust
          </h2>
          <p className="text-charcoal leading-relaxed text-sm sm:text-base">
            All Zone Times began with a simple idea: bringing Delhi NCR's
            local voices forward with seriousness, discipline, and dignity.
            The paper grew from small district reporting to a monthly
            publication that balances city news, regional issues, community
            stories, and public-interest reporting.
          </p>
          <p className="text-charcoal leading-relaxed text-sm sm:text-base">
            Our reporting style is newspaper-first, meaning every page should
            feel useful, readable, and respectful of the reader's time. We focus
            on facts, context, and the kind of journalism that remains relevant
            after the headline fades.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="rounded-lg border border-border bg-white p-4">
              <p className="text-xs uppercase tracking-wider text-muted">
                Founded
              </p>
              <p className="text-2xl font-bold text-newspaper-red">2006</p>
            </div>
            <div className="rounded-lg border border-border bg-white p-4">
              <p className="text-xs uppercase tracking-wider text-muted">
                Focus
              </p>
              <p className="text-lg font-semibold text-charcoal">
                News + Digital Paper
              </p>
            </div>
            <div className="rounded-lg border border-border bg-white p-4">
              <p className="text-xs uppercase tracking-wider text-muted">
                Coverage
              </p>
              <p className="text-lg font-semibold text-charcoal">
                Regional + Community
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-2xl border-2 border-charcoal bg-cream p-5 sm:p-6 h-full">
            <h3 className="text-xl font-bold text-charcoal mb-4">
              Our journey
            </h3>
            <div className="space-y-4 text-sm sm:text-base leading-relaxed text-charcoal">
              <p>
                Starting as a local newsletter, this paper gradually grew into
                district desks, field reporting, community correspondents, and
                a better monthly production rhythm.
              </p>
              <p>
                At every stage, our goal has stayed the same: give readers
                useful news, not noise. That is why the publication now keeps
                separate flows for regional coverage, community news, and
                Digital Paper releases.
              </p>
              <p>
                The direction ahead is simple: stronger reporting, cleaner
                design, and a newsroom that grows without losing its local
                character.
              </p>
            </div>
          </div>
        </div>
      </section>

      <hr className="newspaper-divider" />

      {/* Admin Profile Section */}
      <section className="py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Admin Image */}
          <div className="lg:col-span-1 flex justify-center">
            <div className="bg-cream border-2 border-charcoal p-4 w-full max-w-xs">
              <div className="bg-gray-300 aspect-square flex items-center justify-center rounded text-muted text-sm">
                [Profile photo]
              </div>
            </div>
          </div>

          {/* Admin Info */}
          <div className="lg:col-span-2">
            <h2 className="text-3xl font-bold text-charcoal mb-1">
              {admin.name}
            </h2>
            <p className="text-newspaper-red font-bold mb-4">
              Founder (since {admin.foundedYear})
            </p>

            <div className="bg-cream border-l-4 border-newspaper-red p-4 mb-6">
              <h3 className="font-bold text-charcoal mb-2">Editorial note</h3>
              <p className="text-charcoal leading-relaxed">{admin.bio}</p>
            </div>

            <h3 className="text-xl font-bold text-charcoal mb-3">Journey</h3>
            <p className="text-charcoal leading-relaxed mb-6">
              {admin.journey}
            </p>

            {/* Contact Info */}
            <div className="bg-cream-dark border border-border p-4">
              <h3 className="font-bold text-charcoal mb-3">Contact</h3>
              <ul className="space-y-2 text-sm">
                <li className="flex items-center gap-2">
                  <span className="text-newspaper-red font-bold">✉</span>
                  <a
                    href={`mailto:${admin.email}`}
                    className="text-newspaper-red hover:underline"
                  >
                    {admin.email}
                  </a>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-newspaper-red font-bold">📱</span>
                  <a
                    href={`tel:${admin.phone}`}
                    className="text-newspaper-red hover:underline"
                  >
                    {admin.phone}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <hr className="newspaper-divider" />

      <section className="py-8">
        <h2 className="text-2xl font-bold text-charcoal mb-4">Leadership</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {leadershipProfiles.map((profile) => (
            <Link
              key={profile.slug}
              href={`/about/${profile.slug}`}
              className="group rounded-lg border border-border bg-white p-4 hover:border-newspaper-red transition-colors"
            >
              <p className="text-xs uppercase tracking-wider text-muted">
                {profile.title}
              </p>
              <h3 className="text-lg font-bold text-charcoal mt-1 group-hover:text-newspaper-red transition-colors">
                {profile.name}
              </h3>
              <p className="text-sm text-muted mt-2 line-clamp-3">
                {profile.summary}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <hr className="newspaper-divider" />

      <section className="py-8">
        <h2 className="text-2xl font-bold text-charcoal mb-4">
          What the paper stands for
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-border p-4">
            <h3 className="font-bold text-newspaper-red mb-2">Truth</h3>
            <p className="text-sm text-muted">
              Verified facts, clear sourcing, and no drama for the sake of
              clicks.
            </p>
          </div>
          <div className="bg-white border border-border p-4">
            <h3 className="font-bold text-newspaper-red mb-2">Balance</h3>
            <p className="text-sm text-muted">
              We try to show context, not just heat.
            </p>
          </div>
          <div className="bg-white border border-border p-4">
            <h3 className="font-bold text-newspaper-red mb-2">
              Public interest
            </h3>
            <p className="text-sm text-muted">
              Reader value comes before vanity metrics.
            </p>
          </div>
          <div className="bg-white border border-border p-4">
            <h3 className="font-bold text-newspaper-red mb-2">
              Community duty
            </h3>
            <p className="text-sm text-muted">
              Reporting that understands the neighborhoods behind the headlines.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
