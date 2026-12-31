"use client";

import { useEffect, useState } from "react";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/fields";
import { api, errorMessage } from "@/lib/api";
import type { AdminEdition, Id, PageLink } from "@/types/api";

/** Which printed pages carry this story. */
export default function PageLinks({ articleId, links, save: write }: { articleId: Id; links: PageLink[]; save: (path: string, data: object) => Promise<void> }) {
  const [editions, setEditions] = useState<AdminEdition[]>([]);
  const [editionId, setEditionId] = useState("");
  const [page, setPage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ data: AdminEdition[] }>("/api/admin/editions").then(
      (r) => setEditions(r.data),
      (err) => setError(errorMessage(err, "अंकों की सूची नहीं मिली।")),
    );
  }, []);

  async function save(next: PageLink[]) {
    await write(`/api/articles/${articleId}/pages`, { links: next.filter((link) => !link.archived)
      .map(({ editionFileId, pageNumber, regions }) => ({ editionFileId, pageNumber, regions })) });
    setPage("");
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err, "पृष्ठ जोड़ा नहीं जा सका।"));
    }
    setBusy(false);
  }

  const add = () =>
    run(async () => {
      const pageNumber = Number(page);
      if (!editionId || !Number.isInteger(pageNumber) || pageNumber < 1) return setError("अंक चुनें और सही पृष्ठ संख्या लिखें।");
      const { data } = await api.get<{ data: AdminEdition }>(`/api/admin/editions/${editionId}`);
      const file = [...(data.files ?? [])].reverse().find((f) => f.state === "READY");
      if (!file) return setError("इस अंक की फ़ाइल अभी तैयार नहीं है।");
      await save([...links, { editionFileId: file.id, pageNumber }]);
    });

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="font-bold">छपे पन्ने</legend>
      {links.map((l, i) => (
        <p key={`${l.editionFileId}-${l.pageNumber}`} className="flex items-center gap-3">
          पेज {l.pageNumber}
          {l.archived ? <span>पुरानी फ़ाइल का पेज</span> : <Button variant="text" disabled={busy} aria-label={`पेज ${l.pageNumber} का जोड़ हटाएँ`} onClick={() => run(() => save(links.filter((_, n) => n !== i)))}>
            हटाएँ
          </Button>}
        </p>
      ))}
      <div className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_auto]">
        <Field label="अंक">{(p) => <Select {...p} value={editionId} onValueChange={setEditionId} options={editions.map((e) => ({ value: String(e.id), label: e.title }))} />}</Field>
        <Field label="पृष्ठ">{(p) => <Input {...p} inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />}</Field>
        <Button variant="secondary" busy={busy} onClick={add}>
          पृष्ठ जोड़ें
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </fieldset>
  );
}
