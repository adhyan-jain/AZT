import Link from "next/link";
import { notFound } from "next/navigation";
import { leadershipProfiles } from "@/lib/site-data";

interface RolePageProps {
  params: { role: string };
}

export async function generateStaticParams() {
  return leadershipProfiles.map((profile) => ({ role: profile.slug }));
}

export default async function RolePage({ params }: RolePageProps) {
  const { role } = params;
  const profile = leadershipProfiles.find((item) => item.slug === role);

  if (!profile) {
    notFound();
  }

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-4 py-6 sm:py-8">
      <nav className="text-sm text-muted mb-4">
        <Link href="/about" className="hover:text-newspaper-red">
          About
        </Link>
        <span className="mx-2">›</span>
        <span className="text-charcoal font-medium">{profile.title}</span>
      </nav>

      <article className="rounded-2xl border border-border bg-white p-5 sm:p-8">
        <p className="text-xs uppercase tracking-wider text-muted">
          {profile.designation}
        </p>
        <h1 className="text-3xl font-bold text-charcoal mt-2">
          {profile.name}
        </h1>
        <p className="text-newspaper-red font-semibold mt-1">{profile.title}</p>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4 text-sm sm:text-base text-charcoal leading-relaxed">
            <p>{profile.summary}</p>
            <p>{profile.story}</p>
          </div>

          <aside className="rounded-xl border border-border bg-cream p-4">
            <h2 className="font-bold text-charcoal mb-3">Responsibilities</h2>
            <ul className="space-y-2 text-sm text-muted list-disc pl-5">
              {profile.responsibilities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>

            <div className="mt-4 pt-4 border-t border-border">
              <p className="text-xs uppercase tracking-wider text-muted">
                Contact
              </p>
              <a
                className="text-newspaper-red hover:underline text-sm"
                href={`mailto:${profile.contact}`}
              >
                {profile.contact}
              </a>
            </div>
          </aside>
        </div>
      </article>
    </div>
  );
}
