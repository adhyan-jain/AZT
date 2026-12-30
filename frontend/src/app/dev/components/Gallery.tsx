"use client";

import { Clock } from "lucide-react";
import { useState } from "react";
import Masthead from "@/components/azt/masthead";
import IssueCover from "@/components/azt/issue-cover";
import { EmptyState, LoadingState, NoAccess, Notice } from "@/components/azt/messages";
import PageThumbnails from "@/components/azt/page-thumbnails";
import { LoadError } from "@/components/azt/retry";
import StoryItem from "@/components/azt/story-item";
import StoryRegions, { RegionLegend } from "@/components/azt/story-regions";
import TextSizer from "@/components/azt/text-sizer";
import { Button } from "@/components/ui/button";
import { FilterChip, StatusChip } from "@/components/ui/chip";
import { Checkbox, Field, Input, RadioGroup, Select } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import type { Article, Edition } from "@/types";

const article = {
  id: "1",
  slug: "example",
  title: "नमूना शीर्षक: मोहल्ले के पार्क में पौधारोपण कार्यक्रम",
  excerpt: "यह केवल नमूना पाठ है, जिससे पंक्तियों और मात्राओं की जाँच होती है।",
  createdAt: "2026-07-15T06:00:00Z",
  pdfPageNumber: 6,
  regions: [{ id: "r", name: "जनकपुरी", slug: "janakpuri" }],
} as Article;

const edition = { id: "e", slug: "example", title: "नमूना अंक", startDate: "2026-07-12T18:30:00Z", endDate: "2026-08-12T06:00:00Z", pdfUrl: "x", coverImage: "" } as Edition;

export default function Gallery() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [region, setRegion] = useState("a");
  return (
    <main className="page-wrap flex flex-col gap-8 py-6">
      <Masthead />
      <div className="flex flex-wrap items-center gap-3">
        <Button>प्रकाशित करें</Button>
        <Button busy>प्रकाशित हो रही है</Button>
        <Button disabled>उपलब्ध नहीं</Button>
        <Button variant="secondary">
          <Clock aria-hidden className="size-5" />
          समय तय करें
        </Button>
        <Button variant="dark">अंक की झलक देखें</Button>
        <Button variant="danger">हमेशा के लिए मिटाएँ</Button>
        <Button variant="text">मसौदा हटाएँ</Button>
        <Button variant="link">सभी खबरें</Button>
        <FilterChip selected count={4}>जनकपुरी</FilterChip>
        <FilterChip count={2}>अग्रवाल समाज</FilterChip>
      </div>
      <div className="flex flex-wrap gap-3">
        {(["draft", "review", "returned", "scheduled", "published", "importFailed", "conflict", "processing", "check"] as const).map((s) => (
          <StatusChip key={s} status={s} />
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        <StoryItem article={article} />
        <StoryItem article={article} variant="medium" deck />
        <LoadingState rows={1} />
      </div>
      <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-4">
        <IssueCover edition={edition} badge="वर्तमान माह" caption />
        <IssueCover edition={edition} badge="नवीनतम उपलब्ध अंक" />
        <IssueCover edition={edition} />
        <IssueCover edition={{ ...edition, pdfUrl: "" }} />
      </div>
      <TextSizer />
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <Field label="शीर्षक" help="खबर का मुख्य शीर्षक">{(p) => <Input {...p} />}</Field>
        <Field label="नाम" error="नाम जाँचें">{(p) => <Input {...p} defaultValue="?" />}</Field>
        <Field label="विषय">{(p) => <Select {...p} options={[{ value: "a", label: "जनकपुरी" }, { value: "b", label: "जैन समाज" }]} />}</Field>
        <div>
          <Checkbox label="मुखपृष्ठ पर दिखाएँ" defaultChecked />
          <RadioGroup defaultValue="now" aria-label="कब" options={[{ value: "now", label: "अभी" }, { value: "later", label: "बाद में" }]} />
        </div>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="max-w-sm">
          <StoryRegions
            selectedId={region}
            onSelect={setRegion}
            regions={[
              { id: "a", kind: "story", order: 1, label: "खबर 1", x: 5, y: 5, w: 55, h: 40 },
              { id: "b", kind: "story", order: 2, label: "खबर 2", x: 5, y: 50, w: 55, h: 45 },
              { id: "c", kind: "ad", label: "विज्ञापन", x: 65, y: 5, w: 30, h: 45 },
              { id: "d", kind: "excluded", label: "छोड़ा गया हिस्सा", x: 65, y: 55, w: 30, h: 40 },
            ]}
          >
            <div className="aspect-[3/4] border border-border-dark bg-paper" />
          </StoryRegions>
        </div>
        <RegionLegend />
      </div>
      <PageThumbnails pages={[1, 2, 3, 4, 5]} current={page} onSelect={setPage} />
      <div className="flex flex-col gap-3">
        <LoadError message="अंकों की सूची लोड नहीं हो सकी।" onRetry={() => {}} />
        <Notice tone="warning">नया अंक अभी अपलोड नहीं हुआ है।</Notice>
        <Notice tone="info">यह खबर जाँच में है।</Notice>
        <Notice tone="success">बदलाव सहेज लिए गए।</Notice>
        <Notice tone="offline">इंटरनेट बंद है।</Notice>
        <Button variant="secondary" className="self-start" onClick={() => toast({ message: "खबर हटा दी गई", onUndo: () => {} })}>
          सूचना दिखाएँ
        </Button>
      </div>
      <EmptyState title="इस विषय में अभी कोई खबर नहीं" text="पहली खबर आप भेज सकते हैं।">
        <Button>समाचार भेजें</Button>
      </EmptyState>
      <NoAccess text="बदलाव चाहिए तो अख़बार के मालिक से कहें।" />
    </main>
  );
}
