// Starting points for the new-deal form. The contract stores amounts and
// deadlines, not names: stage names travel in the deal link (`?s=<name>` once
// per stage), so a deal built from any template, or from none, keeps them.

const DAY = 86_400;

export interface Template {
  id: string;
  name: string;
  summary: string;
  /** `null` leaves the field empty for the provider to fill in. */
  stages: { name: string; amount: string; deliverWithin: number | null }[];
  agentPercent: string;
  useAgent: boolean;
  useResolver: boolean;
  releaseDelay: number | null;
  silenceWindow: number | null;
  routeChangeDelay: number | null;
  fundWithin: number | null;
}

export const TEMPLATES: Template[] = [
  {
    id: "project",
    name: "Freelance project",
    summary: "Design, development or writing, paid per milestone as each part is delivered.",
    stages: [
      { name: "Design", amount: "800", deliverWithin: 21 * DAY },
      { name: "Build", amount: "1500", deliverWithin: 60 * DAY },
      { name: "Launch and handover", amount: "700", deliverWithin: 90 * DAY },
    ],
    agentPercent: "10",
    useAgent: false,
    useResolver: true,
    releaseDelay: 2 * DAY,
    silenceWindow: 7 * DAY,
    routeChangeDelay: 7 * DAY,
    fundWithin: 7 * DAY,
  },
  {
    id: "retainer",
    name: "Monthly retainer",
    summary: "Ongoing work paid month by month, with three months held up front.",
    stages: [
      { name: "Month 1", amount: "1000", deliverWithin: 31 * DAY },
      { name: "Month 2", amount: "1000", deliverWithin: 62 * DAY },
      { name: "Month 3", amount: "1000", deliverWithin: 92 * DAY },
    ],
    agentPercent: "10",
    useAgent: false,
    useResolver: true,
    releaseDelay: 1 * DAY,
    silenceWindow: 7 * DAY,
    routeChangeDelay: 7 * DAY,
    fundWithin: 7 * DAY,
  },
  {
    id: "order",
    name: "Order with delivery",
    summary: "Goods bought from a seller abroad, paid out once the order arrives.",
    stages: [{ name: "Delivery of the order", amount: "500", deliverWithin: 30 * DAY }],
    agentPercent: "10",
    useAgent: false,
    useResolver: true,
    releaseDelay: 1 * DAY,
    silenceWindow: 5 * DAY,
    routeChangeDelay: 3 * DAY,
    fundWithin: 3 * DAY,
  },
  {
    id: "booking",
    name: "Booking deposit",
    summary: "A rental, trip, venue or clinic: a deposit to book, the balance on arrival.",
    stages: [
      { name: "Booking confirmed", amount: "300", deliverWithin: 7 * DAY },
      { name: "Arrival", amount: "1200", deliverWithin: 90 * DAY },
    ],
    agentPercent: "10",
    useAgent: false,
    useResolver: true,
    releaseDelay: 1 * DAY,
    silenceWindow: 7 * DAY,
    routeChangeDelay: 7 * DAY,
    fundWithin: 7 * DAY,
  },
  {
    id: "blank",
    name: "Blank deal",
    summary: "Start empty and set every stage, amount and waiting period yourself.",
    stages: [{ name: "", amount: "", deliverWithin: null }],
    agentPercent: "",
    useAgent: false,
    useResolver: false,
    releaseDelay: null,
    silenceWindow: null,
    routeChangeDelay: null,
    fundWithin: null,
  },
  {
    id: "demo",
    name: "Sixty-second demo",
    summary: "One stage with 20 to 30 second waiting periods, to see every step quickly.",
    stages: [{ name: "Demo stage", amount: "50", deliverWithin: 600 }],
    agentPercent: "10",
    useAgent: false,
    useResolver: true,
    releaseDelay: 20,
    silenceWindow: 30,
    routeChangeDelay: 30,
    fundWithin: 3_600,
  },
];

/** The longest stage name the deal page shows, so a crafted link cannot flood it. */
export const MAX_STAGE_NAME = 60;

/**
 * A stage's heading on the deal page. Names come from the link (`?s=`), one per
 * stage; older links name a template instead (`?t=`). Either is used only when
 * it has exactly one name per stage.
 */
export function stageName(link: URLSearchParams, index: number, count: number): string {
  const fromLink = link.getAll("s");
  const fromTemplate = TEMPLATES.find((t) => t.id === link.get("t"))?.stages.map((s) => s.name) ?? [];
  const names = fromLink.length === count ? fromLink : fromTemplate.length === count ? fromTemplate : [];
  const name = (names[index] ?? "").trim().slice(0, MAX_STAGE_NAME);
  const label = `Stage ${index + 1}`;
  return name && name !== label ? `${label}: ${name}` : label;
}

/** The query string that carries a deal's stage names, or "" when none are set. */
export function stageNamesQuery(names: string[]): string {
  const trimmed = names.map((n) => n.trim().slice(0, MAX_STAGE_NAME));
  if (trimmed.every((n) => n === "")) return "";
  const q = new URLSearchParams();
  for (const n of trimmed) q.append("s", n);
  return `?${q.toString()}`;
}
