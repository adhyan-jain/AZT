"use client";

import { Ellipsis, FileUp, PenLine, Star } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/admin/page-parts";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/fields";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/issues";

interface Article {
  id: number;
  title: string;
  createdAt: string;
  isPublished: boolean;
  isHighlighted: boolean;
  standalone: boolean;
  pdfPageNumber: number | null;
  edition?: { title: string; slug: string } | null;
}

const filters = {
  all: { label: "सभी", match: () => true },
  draft: { label: "मसौदे", match: (a: Article) => !a.isPublished },
  published: { label: "प्रकाशित", match: (a: Article) => a.isPublished },
  needsEdition: { label: "अंक तय नहीं", match: (a: Article) => !a.edition && !a.standalone },
  standalone: { label: "स्वतंत्र", match: (a: Article) => a.standalone },
};

const message = (err: unknown, fallback: string) => (err instanceof Error && err.message) || fallback;

export default function AdminArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [doomed, setDoomed] = useState<Article | null>(null);
  const toast = useToast();

  const load = useCallback(
    () =>
      api.get<{ data: Article[] }>("/api/articles?includeUnpublished=true").then(
        (res) => {
          setArticles(res.data);
          setError("");
          setState("ready");
        },
        (err) => {
          setError(message(err, "खबरें लोड नहीं हो सकीं।"));
          setState("ready");
        },
      ),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function patch(article: Article, change: Partial<Article>, done: string) {
    try {
      await api.put(`/api/articles/${article.id}`, change);
      setArticles((prev) => prev.map((a) => (a.id === article.id ? { ...a, ...change } : a)));
      toast({ message: done });
    } catch (err) {
      toast({ message: message(err, "बदलाव सहेजा नहीं जा सका।") });
    }
  }

  async function remove(article: Article) {
    try {
      await api.delete(`/api/articles/${article.id}`);
      setArticles((prev) => prev.filter((a) => a.id !== article.id));
      toast({ message: "खबर मिटा दी गई" });
    } catch (err) {
      toast({ message: message(err, "खबर मिटाई नहीं जा सकी।") });
    }
  }

  const columns: Column<Article>[] = [
    {
      label: "स्थिति",
      plain: true,
      cell: (a) => <StatusChip status={a.isPublished ? "published" : "draft"} />,
    },
    {
      label: "खबर",
      plain: true,
      className: "break-words",
      cell: (a) => (
        <span className="font-heading text-deck">
          {a.isHighlighted && <Star role="img" aria-label="प्रमुख" className="mr-1 inline size-4 fill-gold text-gold" />}
          {a.title}
        </span>
      ),
    },
    {
      label: "अंक",
      cell: (a) =>
        a.edition ? (
          a.pdfPageNumber ? (
            <Link href={`/digital-paper/${a.edition.slug}?page=${a.pdfPageNumber}`} target="_blank" className="underline underline-offset-4">
              {a.edition.title}, पृष्ठ {a.pdfPageNumber}
            </Link>
          ) : (
            a.edition.title
          )
        ) : a.standalone ? (
          "स्वतंत्र"
        ) : (
          "तय नहीं"
        ),
    },
    { label: "समय", className: "lg:whitespace-nowrap", cell: (a) => formatDate(a.createdAt, { dateStyle: "medium" }) },
    {
      label: "काम",
      plain: true,
      cell: (a) => (
        <div className="flex items-center gap-2 lg:justify-end">
          <Button variant="link" className="whitespace-nowrap" onClick={() => patch(a, { isPublished: !a.isPublished }, a.isPublished ? "प्रकाशन हटा दिया गया" : "खबर प्रकाशित हो गई")}>
            {a.isPublished ? "प्रकाशन हटाएँ" : "प्रकाशित करें"}
          </Button>
          <Menu>
            <MenuTrigger aria-label={`और काम: ${a.title}`} className="flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-cream-dark">
              <Ellipsis aria-hidden />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onSelect={() => patch(a, { isHighlighted: !a.isHighlighted }, a.isHighlighted ? "प्रमुख से हटाया" : "प्रमुख बनाया")}>
                {a.isHighlighted ? "प्रमुख से हटाएँ" : "प्रमुख बनाएँ"}
              </MenuItem>
              <MenuItem onSelect={() => setDoomed(a)}>मिटाएँ</MenuItem>
            </MenuContent>
          </Menu>
        </div>
      ),
    },
  ];

  const found = articles
    .filter((a) => a.title.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  return (
    <>
      <PageHeader title="संपादकीय कतार">
        <Input type="search" aria-label="कतार में खोजें" placeholder="कतार में खोजें…" value={query} onChange={(e) => setQuery(e.target.value)} className="sm:!w-72" />
      </PageHeader>

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        {[
          { href: "/admin/articles/new", title: "नई खबर लिखें", text: "शीर्षक, पाठ और तस्वीर जोड़ें", icon: PenLine, tone: "bg-newspaper-red hover:bg-newspaper-red-dark" },
          { href: "/admin/editions/new", title: "नया अंक अपलोड करें", text: "PDF और पहले पन्ने की तस्वीर", icon: FileUp, tone: "bg-charcoal hover:bg-charcoal-light" },
        ].map(({ href, title, text, icon: Icon, tone }) => (
          <Link key={href} href={href} className={`flex min-h-22 items-center gap-4 rounded-control px-5 py-3 text-white ${tone}`}>
            <Icon aria-hidden className="size-7 shrink-0" />
            <span>
              <span className="block text-headline-list font-semibold">{title}</span>
              <span className="block">{text}</span>
            </span>
          </Link>
        ))}
      </div>

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setState("loading");
            load();
          }}
        />
      ) : (
        <Tabs defaultValue="all">
          <TabsList aria-label="कतार की सूची" className="mb-4">
            {Object.entries(filters).map(([key, f]) => (
              <TabsTrigger key={key} value={key}>
                {f.label} {state === "ready" && <span className="tabular-nums">({articles.filter(f.match).length})</span>}
              </TabsTrigger>
            ))}
          </TabsList>
          {Object.entries(filters).map(([key, f]) => (
            <TabsContent key={key} value={key}>
              <DataTable
                caption="खबरें"
                state={state}
                columns={columns}
                rows={found.filter(f.match)}
                rowKey={(a) => a.id}
                empty={{
                  title: "यहाँ कोई खबर नहीं",
                  text: "इस सूची में अभी कुछ बाकी नहीं है।",
                  action: (
                    <Button asChild>
                      <Link href="/admin/articles/new">नई खबर लिखें</Link>
                    </Button>
                  ),
                }}
              />
            </TabsContent>
          ))}
        </Tabs>
      )}

      <Dialog open={!!doomed} onOpenChange={(open) => !open && setDoomed(null)}>
        <DialogContent title="खबर मिटाएँ?" description={doomed?.title}>
          <p className="mb-4">मिटाई गई खबर वापस नहीं आएगी।</p>
          <div className="flex flex-wrap justify-end gap-3">
            <DialogClose asChild>
              <Button variant="secondary">रहने दें</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button variant="danger" onClick={() => doomed && remove(doomed)}>
                हमेशा के लिए मिटाएँ
              </Button>
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
