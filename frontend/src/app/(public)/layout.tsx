import Masthead from "@/components/azt/masthead";
import SiteFooter from "@/components/shell/site-footer";
import SiteNav from "@/components/shell/site-nav";
import UtilityBar from "@/components/shell/utility-bar";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:block focus:bg-paper focus:p-3">
        सीधे सामग्री पर जाएँ
      </a>
      <header>
        <UtilityBar />
        <Masthead />
        <SiteNav />
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
