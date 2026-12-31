import { z } from "zod";

const days = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(3650));
export const retentionDays = () => ({
  submissions: days.parse(process.env.SUBMISSION_RETENTION_DAYS ?? "90"),
  entries: days.parse(process.env.EVENT_ENTRY_RETENTION_DAYS ?? "180"),
  minors: days.parse(process.env.MINOR_ENTRY_RETENTION_DAYS ?? "30"),
});
export const afterDays = (date: Date, days: number) => new Date(+date + days * 86_400_000);
