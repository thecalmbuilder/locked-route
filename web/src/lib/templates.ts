// Starting points for the new-deal form. Stage names live only here and in the
// deal link (`?t=<id>`); the contract stores amounts and deadlines, not names.

const DAY = 86_400;

export interface Template {
  id: string;
  name: string;
  summary: string;
  stages: { name: string; amount: string; deliverWithin: number }[];
  agentPercent: string;
  useAgent: boolean;
  useResolver: boolean;
  releaseDelay: number;
  silenceWindow: number;
  routeChangeDelay: number;
  fundWithin: number;
}

export const TEMPLATES: Template[] = [
  {
    id: "migration",
    name: "Investment migration",
    summary: "Residency or citizenship-by-investment advisory, paid in four stages over a year.",
    stages: [
      { name: "Due diligence", amount: "1000", deliverWithin: 30 * DAY },
      { name: "Government filing", amount: "2500", deliverWithin: 90 * DAY },
      { name: "Approval in principle", amount: "2500", deliverWithin: 270 * DAY },
      { name: "Completion", amount: "2000", deliverWithin: 365 * DAY },
    ],
    agentPercent: "10",
    useAgent: true,
    useResolver: true,
    releaseDelay: 3 * DAY,
    silenceWindow: 14 * DAY,
    routeChangeDelay: 7 * DAY,
    fundWithin: 14 * DAY,
  },
  {
    id: "medical",
    name: "Medical travel",
    summary: "A clinic abroad: booking deposit, arrival, completion of treatment.",
    stages: [
      { name: "Booking deposit", amount: "500", deliverWithin: 14 * DAY },
      { name: "Arrival", amount: "1500", deliverWithin: 60 * DAY },
      { name: "Completion of treatment", amount: "2000", deliverWithin: 90 * DAY },
    ],
    agentPercent: "5",
    useAgent: false,
    useResolver: true,
    releaseDelay: 2 * DAY,
    silenceWindow: 7 * DAY,
    routeChangeDelay: 7 * DAY,
    fundWithin: 14 * DAY,
  },
  {
    id: "general",
    name: "General service",
    summary: "Any service paid in three equal stages.",
    stages: [
      { name: "Stage 1", amount: "1000", deliverWithin: 30 * DAY },
      { name: "Stage 2", amount: "1000", deliverWithin: 60 * DAY },
      { name: "Stage 3", amount: "1000", deliverWithin: 90 * DAY },
    ],
    agentPercent: "10",
    useAgent: false,
    useResolver: true,
    releaseDelay: 1 * DAY,
    silenceWindow: 7 * DAY,
    routeChangeDelay: 3 * DAY,
    fundWithin: 7 * DAY,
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

export function templateById(id: string | null): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export function stageName(templateId: string | null, index: number, count: number): string {
  const t = templateById(templateId);
  const name = t && t.stages.length === count ? t.stages[index]?.name : undefined;
  return name && name !== `Stage ${index + 1}` ? `Stage ${index + 1}: ${name}` : `Stage ${index + 1}`;
}
