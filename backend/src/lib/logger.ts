import { clock } from "./clock";

type Details = Record<string, string | number | boolean>;

export function log(level: "info" | "warn" | "error", event: string, details: Details = {}) {
  console[level](JSON.stringify({ time: clock.now().toISOString(), level, event, ...details }));
}
