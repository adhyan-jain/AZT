"use client";

import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function YearTabs({ years }: { years: { year: string; content: ReactNode }[] }) {
  return (
    <Tabs defaultValue={years[0].year}>
      <TabsList aria-label="वर्ष" className="mb-6 gap-2 border-b-2 border-charcoal pb-3">
        {years.map(({ year }) => (
          <TabsTrigger
            key={year}
            value={year}
            className="rounded-control border border-control bg-paper px-5 data-[state=active]:border-charcoal data-[state=active]:bg-charcoal data-[state=active]:text-white"
          >
            {year}
          </TabsTrigger>
        ))}
      </TabsList>
      {years.map(({ year, content }) => (
        // All years stay in the HTML so every issue link is crawlable.
        <TabsContent key={year} value={year} forceMount className="data-[state=inactive]:hidden">
          {content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
