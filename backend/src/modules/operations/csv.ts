export function csv(rows: (string | number | boolean | null)[][]) {
  const field = (value: string | number | boolean | null) => {
    const text = String(value ?? "");
    const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text) ? "'" + text : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + rows.map((row) => row.map(field).join(",")).join("\r\n") + "\r\n";
}
