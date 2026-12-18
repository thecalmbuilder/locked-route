import { cloneElement, useState, type FormEvent, type ReactElement } from "react";
import { Link } from "react-router-dom";
import { StrKey } from "@stellar/stellar-sdk";
import type { DealTerms } from "../contract";
import { createDeal } from "../lib/chain";
import { describeError } from "../lib/errors";
import { parseXlm, xlm } from "../lib/format";
import { MAX_STAGE_NAME, TEMPLATES, stageNamesQuery, type Template } from "../lib/templates";
import { useWallet } from "../lib/wallet";
import { CopyButton } from "../components/CopyButton";
import { EXPLORER, TOKEN_ID } from "../config";

const UNITS = [
  { id: "seconds", size: 1 },
  { id: "minutes", size: 60 },
  { id: "hours", size: 3_600 },
  { id: "days", size: 86_400 },
] as const;
type Unit = (typeof UNITS)[number]["id"];
const YEAR = 365 * 86_400;

interface Span {
  value: string;
  unit: Unit;
}

const EMPTY_SPAN: Span = { value: "", unit: "days" };

function toSpan(seconds: number | null): Span {
  if (seconds === null) return EMPTY_SPAN;
  const unit = [...UNITS].reverse().find((u) => seconds % u.size === 0) ?? UNITS[0];
  return { value: String(seconds / unit.size), unit: unit.id };
}

function seconds(span: Span): number | null {
  if (!/^\d+$/.test(span.value.trim())) return null;
  const s = Number(span.value) * UNITS.find((u) => u.id === span.unit)!.size;
  return s >= 1 && s <= YEAR ? s : null;
}

interface StageInput {
  name: string;
  amount: string;
  within: Span;
  /** Percent the client gets back on cancelling before delivery. */
  refund: string;
}

interface Form {
  payout: string;
  client: string;
  useAgent: boolean;
  agent: string;
  agentPercent: string;
  useResolver: boolean;
  resolver: string;
  stages: StageInput[];
  releaseDelay: Span;
  silenceWindow: Span;
  routeChangeDelay: Span;
  fundWithin: Span;
}

function fromTemplate(t: Template, payout: string): Form {
  return {
    payout,
    client: "",
    useAgent: t.useAgent,
    agent: "",
    agentPercent: t.agentPercent,
    useResolver: t.useResolver,
    resolver: "",
    stages: t.stages.map((s) => ({ name: s.name, amount: s.amount, within: toSpan(s.deliverWithin), refund: s.cancelRefund })),
    releaseDelay: toSpan(t.releaseDelay),
    silenceWindow: toSpan(t.silenceWindow),
    routeChangeDelay: toSpan(t.routeChangeDelay),
    fundWithin: toSpan(t.fundWithin),
  };
}

const isAccount = (a: string) => StrKey.isValidEd25519PublicKey(a.trim());

/** A percent from 0 to 100 with up to two decimals, as basis points, or null. */
function percentToBps(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const bps = Math.round(Number(t) * 100);
  return bps <= 10_000 ? bps : null;
}

type Errors = Partial<Record<string, string>>;

function validate(f: Form, provider: string | null): Errors {
  const e: Errors = {};
  if (!isAccount(f.payout)) e.payout = "Enter a Stellar account address that starts with G.";
  if (f.client && !isAccount(f.client)) e.client = "Enter a Stellar account address, or leave this empty.";
  if (f.useAgent) {
    if (!isAccount(f.agent)) e.agent = "Enter the agent’s Stellar account address.";
    const p = Number(f.agentPercent);
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(f.agentPercent) || p > 50) e.agentPercent = "A share from 0 to 50 percent.";
  }
  if (f.useResolver && !isAccount(f.resolver)) e.resolver = "Enter the resolver’s Stellar account address.";

  const client = f.client.trim();
  const payout = f.payout.trim();
  if (client && (client === payout || client === provider)) e.client = "The client must be a different account from the provider and the payout address.";
  if (f.useAgent && client && f.agent.trim() === client) e.agent = "The agent cannot be the client.";
  if (f.useResolver) {
    const r = f.resolver.trim();
    if ([provider, payout, client, f.useAgent ? f.agent.trim() : ""].includes(r)) e.resolver = "The resolver must be a neutral account with no other role.";
  }

  if (f.stages.length < 1 || f.stages.length > 12) e.stages = "A deal has 1 to 12 stages.";
  f.stages.forEach((s, i) => {
    if (parseXlm(s.amount) === null) e[`amount-${i}`] = "A positive amount, up to 7 decimal places.";
    if (seconds(s.within) === null) e[`within-${i}`] = "From 1 second to 1 year.";
    if (percentToBps(s.refund) === null) e[`refund-${i}`] = "A percent from 0 to 100.";
  });
  for (const k of ["releaseDelay", "silenceWindow", "routeChangeDelay", "fundWithin"] as const) {
    if (seconds(f[k]) === null) e[k] = "From 1 second to 1 year.";
  }
  return e;
}

function toTerms(f: Form): DealTerms {
  return {
    payout: f.payout.trim(),
    client: f.client.trim() || null,
    agent: f.useAgent ? f.agent.trim() : null,
    agent_bps: f.useAgent ? Math.round(Number(f.agentPercent) * 100) : 0,
    resolver: f.useResolver ? f.resolver.trim() : null,
    token: TOKEN_ID,
    stages: f.stages.map((s) => ({
      amount: parseXlm(s.amount)!,
      deliver_within: BigInt(seconds(s.within)!),
      cancel_refund_bps: percentToBps(s.refund)!,
    })),
    release_delay: BigInt(seconds(f.releaseDelay)!),
    silence_window: BigInt(seconds(f.silenceWindow)!),
    route_change_delay: BigInt(seconds(f.routeChangeDelay)!),
    fund_by: BigInt(Math.floor(Date.now() / 1000) + seconds(f.fundWithin)!),
  };
}

export function NewDeal() {
  const { address, signer, connect } = useWallet();
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [form, setForm] = useState<Form>(() => fromTemplate(TEMPLATES[0], ""));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: bigint; txHash: string } | null>(null);

  const payout = form.payout || address || "";
  const effective = { ...form, payout };
  const errors = validate(effective, address);
  const valid = Object.keys(errors).length === 0;
  const total = form.stages.reduce((sum, s) => sum + (parseXlm(s.amount) ?? 0n), 0n);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const err = (k: string) => (touched ? errors[k] : undefined);

  function pick(t: Template) {
    setTemplateId(t.id);
    setForm(fromTemplate(t, form.payout));
    setTouched(false);
  }

  function addStage() {
    set("stages", [...form.stages, { name: "", amount: "", within: EMPTY_SPAN, refund: "" }]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (!address || !valid) return;
    setBusy(true);
    try {
      setCreated(await createDeal(address, signer, toTerms(effective)));
    } catch (x) {
      setError(describeError(x));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    const path = `/deal/${created.id}${stageNamesQuery(form.stages.map((s) => s.name))}`;
    const link = `${location.origin}${location.pathname}#${path}`;
    return (
      <div className="stack-lg">
        <section className="stack">
          <h1>Deal {created.id.toString()} is ready for payment</h1>
          <p>Send this link to the client. They pay from the deal page, and can check every term there first.</p>
          <div className="panel stack">
            <code className="address selectable">{link}</code>
            <div className="actions">
              <CopyButton text={link} label="Copy the link" className="button secondary" failHint="Could not copy. Click the link above to select it, then copy it." />
              <Link className="button" to={path}>
                Open the deal page
              </Link>
              <a href={`${EXPLORER}/tx/${created.txHash}`}>View the transaction</a>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <section className="stack">
        <h1>New deal</h1>
        <p className="muted">
          You are the provider. Everything you set here is fixed once the deal is created, except the payout address,
          which can change only with the client’s confirmation and a waiting period. Amounts are in testnet XLM.
        </p>
      </section>

      <fieldset className="plain-fieldset">
        <legend>
          <h2>Start from a template, or a blank deal</h2>
        </legend>
        <div className="template-list">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" className="template" aria-pressed={t.id === templateId} onClick={() => pick(t)}>
              <span className="name">{t.name}</span>
              <span className="small muted">{t.summary}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <section className="panel stack" aria-labelledby="who-title">
        <h2 id="who-title">Who is in the deal</h2>
        <Field id="payout" label="Payout address" hint="Where your payments go. It can be your own account." error={err("payout")}>
          <input id="payout" value={payout} onChange={(e) => set("payout", e.target.value)} placeholder="G…" spellCheck={false} autoComplete="off" />
        </Field>
        <Field id="client" label="Client address (optional)" hint="Leave empty to let whoever pays first become the client." error={err("client")}>
          <input id="client" value={form.client} onChange={(e) => set("client", e.target.value)} placeholder="G…" spellCheck={false} autoComplete="off" />
        </Field>
        <label className="check">
          <input type="checkbox" checked={form.useAgent} onChange={(e) => set("useAgent", e.target.checked)} />
          A referring agent earns a share of each payment
        </label>
        {form.useAgent && (
          <div className="grid-2">
            <Field id="agent" label="Agent address" error={err("agent")}>
              <input id="agent" value={form.agent} onChange={(e) => set("agent", e.target.value)} placeholder="G…" spellCheck={false} autoComplete="off" />
            </Field>
            <Field id="agentPercent" label="Agent share, in percent" hint="Taken from each payment to you, up to 50." error={err("agentPercent")}>
              <input id="agentPercent" inputMode="decimal" value={form.agentPercent} onChange={(e) => set("agentPercent", e.target.value)} />
            </Field>
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={form.useResolver} onChange={(e) => set("useResolver", e.target.checked)} />
          A neutral resolver can split a frozen stage
        </label>
        {form.useResolver ? (
          <Field id="resolver" label="Resolver address" hint="Can only divide a frozen stage between you and the client. Never receives money." error={err("resolver")}>
            <input id="resolver" value={form.resolver} onChange={(e) => set("resolver", e.target.value)} placeholder="G…" spellCheck={false} autoComplete="off" />
          </Field>
        ) : (
          <p className="small muted">Without a resolver, a frozen stage stays locked until you and the client agree on a split.</p>
        )}
      </section>

      <section className="panel stack" aria-labelledby="stages-title">
        <h2 id="stages-title">Stages</h2>
        <p className="small muted">
          Stage names travel in the deal link. The contract stores the amounts and deadlines. The client may cancel at
          any time: each stage not yet delivered then goes back to the client by the refund you set here, and you keep
          the rest as a cancellation fee. A stage past its delivery deadline always goes back in full.
        </p>
        {form.stages.map((s, i) => (
          <div className="stage-row" key={i}>
            <Field id={`name-${i}`} label={`Stage ${i + 1} name`}>
              <input
                id={`name-${i}`}
                value={s.name}
                maxLength={MAX_STAGE_NAME}
                placeholder="For example, Final delivery"
                onChange={(e) => set("stages", form.stages.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
            </Field>
            <Field id={`amount-${i}`} label="Amount (XLM)" error={err(`amount-${i}`)}>
              <input
                id={`amount-${i}`}
                inputMode="decimal"
                value={s.amount}
                onChange={(e) => set("stages", form.stages.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
              />
            </Field>
            <SpanField
              id={`within-${i}`}
              label="Deliver within (after payment)"
              span={s.within}
              error={err(`within-${i}`)}
              onChange={(within) => set("stages", form.stages.map((x, j) => (j === i ? { ...x, within } : x)))}
            />
            <Field id={`refund-${i}`} label="Refund if cancelled (%)" error={err(`refund-${i}`)}>
              <input
                id={`refund-${i}`}
                inputMode="decimal"
                value={s.refund}
                onChange={(e) => set("stages", form.stages.map((x, j) => (j === i ? { ...x, refund: e.target.value } : x)))}
              />
            </Field>
            <button
              type="button"
              className="button quiet"
              disabled={form.stages.length === 1}
              onClick={() => set("stages", form.stages.filter((_, j) => j !== i))}
              aria-label={`Remove stage ${i + 1}`}
            >
              Remove
            </button>
          </div>
        ))}
        {err("stages") && <p className="field-error">{err("stages")}</p>}
        <div className="actions">
          <button
            type="button"
            className="button secondary"
            disabled={form.stages.length >= 12}
            onClick={addStage}
          >
            Add a stage
          </button>
          <span className="muted">Total: {xlm(total)}</span>
        </div>
      </section>

      <section className="panel stack" aria-labelledby="waits-title">
        <h2 id="waits-title">Waiting periods</h2>
        <div className="grid-2">
          <SpanField id="releaseDelay" label="Wait after the client approves" hint="The client can still freeze the payment during this time." span={form.releaseDelay} error={err("releaseDelay")} onChange={(v) => set("releaseDelay", v)} />
          <SpanField id="silenceWindow" label="Silence window" hint="If the client says nothing this long after delivery, anyone can release the payment." span={form.silenceWindow} error={err("silenceWindow")} onChange={(v) => set("silenceWindow", v)} />
          <SpanField id="routeChangeDelay" label="Wait before a new payout address applies" hint="Starts after the client confirms the change." span={form.routeChangeDelay} error={err("routeChangeDelay")} onChange={(v) => set("routeChangeDelay", v)} />
          <SpanField id="fundWithin" label="The client must pay within" span={form.fundWithin} error={err("fundWithin")} onChange={(v) => set("fundWithin", v)} />
        </div>
      </section>

      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        {address ? (
          <button type="submit" className="button" disabled={busy} aria-busy={busy}>
            {busy ? "Waiting for the wallet…" : "Create the deal"}
          </button>
        ) : (
          <>
            <button type="button" className="button" onClick={connect}>
              Connect wallet
            </button>
            <span className="small muted">Connect the provider’s wallet to create the deal.</span>
          </>
        )}
        {touched && !valid && <span className="field-error">Some fields need attention.</span>}
      </div>
    </form>
  );
}

function Field(props: { id: string; label: string; hint?: string; error?: string; children: ReactElement<{ "aria-describedby"?: string; "aria-invalid"?: boolean }> }) {
  const { id, label, hint, error, children } = props;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        "aria-describedby": [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

function SpanField(props: { id: string; label: string; hint?: string; span: Span; error?: string; onChange: (s: Span) => void }) {
  const { id, label, hint, span, error, onChange } = props;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="unit-row">
        <input
          id={id}
          inputMode="numeric"
          value={span.value}
          onChange={(e) => onChange({ ...span, value: e.target.value })}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined}
        />
        <select aria-label={`${label}: unit`} value={span.unit} onChange={(e) => onChange({ ...span, unit: e.target.value as Unit })}>
          {UNITS.map((u) => (
            <option key={u.id} value={u.id}>
              {u.id}
            </option>
          ))}
        </select>
      </div>
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

