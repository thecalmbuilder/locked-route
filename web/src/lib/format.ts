import { STROOPS } from "../config";

/** 12345678900n -> "1,234.56789 XLM" (trailing zeros dropped). */
export function xlm(stroops: bigint, unit = true): string {
  const neg = stroops < 0n;
  const v = neg ? -stroops : stroops;
  const whole = (v / STROOPS).toLocaleString("en-US");
  const frac = (v % STROOPS).toString().padStart(7, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}${unit ? " XLM" : ""}`;
}

/** "1,234.5" -> stroops, or null when the text is not a positive amount with at most 7 decimals. */
export function parseXlm(text: string): bigint | null {
  const t = text.replace(/[,\s]/g, "");
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(t);
  if (!m) return null;
  const v = BigInt(m[1]) * STROOPS + BigInt((m[2] ?? "").padEnd(7, "0") || "0");
  return v > 0n ? v : null;
}

const UNITS: [number, string][] = [
  [86_400, "day"],
  [3_600, "hour"],
  [60, "minute"],
  [1, "second"],
];

/** 90061 -> "1 day 1 hour" (the two largest units). */
export function duration(seconds: number | bigint): string {
  let s = Math.max(0, Math.round(Number(seconds)));
  if (s === 0) return "0 seconds";
  const parts: string[] = [];
  for (const [size, name] of UNITS) {
    const n = Math.floor(s / size);
    if (n > 0) {
      parts.push(`${n} ${name}${n === 1 ? "" : "s"}`);
      s -= n * size;
    }
    if (parts.length === 2) break;
  }
  return parts.join(" ");
}

/** Time left until a timestamp, in words. */
export function until(target: number | bigint, now: number): string {
  const left = Number(target) - now;
  return left <= 0 ? "now" : `in ${duration(left)}`;
}

export function dateTime(seconds: number | bigint): string {
  return formatDate(new Date(Number(seconds) * 1000));
}

/** US date and time, in the reader's own time zone: "Dec 18, 2026, 4:32 PM". */
export function formatDate(date: Date): string {
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

export function percent(bps: number): string {
  const p = bps / 100;
  return `${Number.isInteger(p) ? p : p.toFixed(2)}%`;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}
