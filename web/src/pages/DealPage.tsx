import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { Deal, Stage } from "../contract";
import { getActivity, getDeal, send, signed, type Activity } from "../lib/chain";
import { describeError } from "../lib/errors";
import { dateTime, duration, nowSeconds, percent, until, xlm } from "../lib/format";
import { cancelPreview, held, offerText, rolesOf, stageActions, stageView, type Role, type StageActionId } from "../lib/rules";
import { stageName } from "../lib/templates";
import { useWallet } from "../lib/wallet";
import { Address } from "../components/Address";
import { LockIcon } from "../components/LockIcon";
import { ActivityList } from "../components/ActivityList";
import { EXPLORER, TOKEN_ID } from "../config";

type Outcome = { kind: "success" | "error"; text: string; txHash?: string } | null;

function useNow(): number {
  const [now, setNow] = useState(nowSeconds);
  useEffect(() => {
    const t = setInterval(() => setNow(nowSeconds()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function DealPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const idText = params.id ?? "";
  const valid = /^\d+$/.test(idText);
  const id = valid ? BigInt(idText) : 0n;

  const { address, signer, connect } = useWallet();
  const now = useNow();
  const [deal, setDeal] = useState<Deal | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activity, setActivity] = useState<{ items: Activity[]; complete: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  // Bumped after every successful step so the deal and its history reload.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!valid) return;
    let live = true;
    getDeal(id).then(
      (d) => {
        if (!live) return;
        setDeal(d);
        setLoadError(null);
      },
      (e) => live && setLoadError(describeError(e)),
    );
    getActivity(id).then(
      (a) => live && setActivity(a),
      () => live && setActivity({ items: [], complete: false }),
    );
    return () => {
      live = false;
    };
  }, [id, valid, version]);

  const run = useCallback(
    async (key: string, call: (c: ReturnType<typeof signed>) => Promise<Parameters<typeof send>[0]>) => {
      if (!address) return;
      setBusy(key);
      setOutcome(null);
      try {
        const res = await send(await call(signed(address, signer)));
        setOutcome({ kind: "success", text: "Done. The deal below shows the new state.", txHash: res.txHash });
        setVersion((v) => v + 1);
      } catch (e) {
        setOutcome({ kind: "error", text: describeError(e) });
      } finally {
        setBusy(null);
      }
    },
    [address, signer],
  );

  if (!valid) return <Missing text="A deal number is a whole number, such as 12." />;
  if (loadError) return <Missing text={loadError} />;
  if (!deal) {
    return (
      <p className="muted" role="status">
        Reading deal {idText} from the Stellar testnet…
      </p>
    );
  }

  const roles = rolesOf(deal, address);
  const locked = held(deal);
  const status = deal.status.tag;
  const tokenName = deal.token === TOKEN_ID ? "XLM" : "tokens";

  return (
    <div className="stack-lg">
      <section className="stack" aria-labelledby="deal-title">
        <div className="deal-head">
          <div className="deal-title">
            <h1 id="deal-title">Deal {idText}</h1>
            <span className="status-tag" data-tone={status}>
              {statusLabel(status)}
            </span>
          </div>
          <p className="muted">
            {status === "Open" && `Waiting for the client to pay. Open for payment until ${dateTime(deal.fund_by)}.`}
            {status === "Funded" && `Funded on ${dateTime(deal.funded_at ?? 0n)}.`}
            {status === "Closed" && "Every stage is settled. Nothing is held any more."}
            {status === "Cancelled" && "The provider withdrew this deal before anyone paid."}
          </p>
        </div>
        <div className="amount-block">
          <p className="amount-locked">{status === "Open" ? xlm(deal.total) : xlm(locked)}</p>
          <p className="muted">
            {status === "Open"
              ? `to be paid in ${tokenName}, in ${deal.stages.length} stage${deal.stages.length === 1 ? "" : "s"}`
              : `held by the contract now, of ${xlm(deal.total)} paid in`}
          </p>
        </div>
        <RoleLine roles={roles} connected={!!address} onConnect={connect} />
      </section>

      {outcome && (
        <div className={`notice ${outcome.kind}`} role={outcome.kind === "error" ? "alert" : "status"}>
          {outcome.text}{" "}
          {outcome.txHash && <a href={`${EXPLORER}/tx/${outcome.txHash}`}>View the transaction</a>}
        </div>
      )}

      {deal.pending_payout && (
        <RouteChangeBanner deal={deal} roles={roles} now={now} busy={busy} connected={!!address} run={run} id={id} address={address} />
      )}

      {status === "Open" && <FundPanel deal={deal} roles={roles} address={address} now={now} busy={busy} run={run} id={id} connect={connect} />}

      <section className="stack" aria-labelledby="exits-title">
        <h2 id="exits-title">Where this money can go</h2>
        <p className="muted">These are the only addresses the contract can ever pay for this deal.</p>
        <div className="exits">
          <div className="exit">
            <span className="role">Client: refunds</span>
            {deal.client ? <Address value={deal.client} label="Client address" /> : <span className="muted">Set by whoever pays the deposit.</span>}
            <span className="lock-line">
              <LockIcon /> Fixed for the life of the deal
            </span>
          </div>
          <div className="exit">
            <span className="role">Payout address: provider payments</span>
            <Address value={deal.payout} label="Payout address" />
            <span className="lock-line">
              <LockIcon /> Changes need both sides and a wait of {duration(deal.route_change_delay)}
            </span>
          </div>
          <div className="exit">
            <span className="role">Agent: {deal.agent ? `${percent(deal.agent_bps)} of each payment` : "none"}</span>
            {deal.agent ? <Address value={deal.agent} label="Agent address" /> : <span className="muted">No agent on this deal.</span>}
            <span className="lock-line">
              <LockIcon /> Fixed for the life of the deal
            </span>
          </div>
        </div>
        <dl className="parties">
          <div>
            <dt>The provider signs as</dt>
            <dd>
              <Address value={deal.provider} label="Provider address" />
            </dd>
          </div>
          <div>
            <dt>Resolver</dt>
            <dd>
              {deal.resolver ? (
                <>
                  <Address value={deal.resolver} label="Resolver address" />
                  <span className="small muted">Can only divide a frozen stage between the addresses above.</span>
                </>
              ) : (
                <span className="muted">There is no resolver.</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section className="stack" aria-labelledby="stages-title">
        <h2 id="stages-title">Stages</h2>
        <p className="small muted">Stage names come from the deal link. Amounts, deadlines and rules come from the contract.</p>
        <ol className="stage-list">
          {deal.stages.map((st, i) => (
            <StageCard
              key={i}
              deal={deal}
              st={st}
              index={i}
              name={stageName(search, i, deal.stages.length)}
              roles={roles}
              connected={!!address}
              now={now}
              busy={busy}
              onAction={(action, bps) =>
                run(`stage-${i}-${action}`, (c) => stageCall(c, action, id, i, address!, bps, st))
              }
            />
          ))}
        </ol>
      </section>

      {status === "Funded" && roles.has("client") && (
        <CancelPanel deal={deal} now={now} busy={busy} run={run} id={id} nameOf={(i) => stageName(search, i, deal.stages.length)} />
      )}

      <section className="panel stack" aria-labelledby="rules-title">
        <h2 id="rules-title">Rules of this deal</h2>
        <dl className="rules">
          <dt>Wait after approval</dt>
          <dd>
            {duration(deal.release_delay)} before approved work can be paid. The client can freeze it until it is paid.{" "}
            <ShortFlag seconds={deal.release_delay} />
          </dd>
          <dt>Silence window</dt>
          <dd>
            If the client says nothing for {duration(deal.silence_window)} after a delivery claim, anyone can release the
            payment. <ShortFlag seconds={deal.silence_window} />
          </dd>
          <dt>Payout address change</dt>
          <dd>
            The provider proposes, the client confirms, then {duration(deal.route_change_delay)} must pass. Either side
            can cancel until it is applied. <ShortFlag seconds={deal.route_change_delay} />
          </dd>
          <dt>If the client cancels</dt>
          <dd>
            Each stage not yet delivered goes back to the client at the rate shown on it, and the provider side keeps the
            rest as a cancellation fee. A stage past its delivery deadline goes back in full. Delivered, approved and
            frozen stages are not affected.
          </dd>
          <dt>Missed delivery</dt>
          <dd>If a stage is not marked delivered by its deadline, anyone can refund it to the client.</dd>
        </dl>
      </section>

      <section className="stack" aria-labelledby="activity-title">
        <h2 id="activity-title">Activity</h2>
        <ActivityList activity={activity} deal={deal} />
      </section>
    </div>
  );
}

function statusLabel(s: Deal["status"]["tag"]): string {
  return { Open: "Waiting for payment", Funded: "Funded", Closed: "Settled", Cancelled: "Cancelled" }[s];
}

function ShortFlag({ seconds }: { seconds: bigint }) {
  return seconds < 3600n ? <span className="flag">Under one hour: suitable for a demo only</span> : null;
}

function Missing({ text }: { text: string }) {
  return (
    <div className="stack">
      <h1>Deal not available</h1>
      <p>{text}</p>
      <p>
        <Link to="/new">Create a deal</Link>
      </p>
    </div>
  );
}

function RoleLine({ roles, connected, onConnect }: { roles: Set<Role>; connected: boolean; onConnect: () => void }) {
  if (!connected) {
    return (
      <p className="small muted">
        Anyone can read this page. To act on the deal,{" "}
        <button type="button" className="link-button" onClick={onConnect}>
          connect a wallet
        </button>
        .
      </p>
    );
  }
  const names: Record<Role, string> = { provider: "provider", client: "client", payout: "payout address", agent: "agent", resolver: "resolver" };
  const list = [...roles].map((r) => names[r]);
  return (
    <p className="small muted">
      {list.length ? `You are connected as the ${list.join(" and the ")}.` : "The connected account holds no role in this deal. It can still trigger steps whose time has come."}
    </p>
  );
}

type Run = (key: string, call: (c: ReturnType<typeof signed>) => Promise<Parameters<typeof send>[0]>) => Promise<void>;

function FundPanel(props: {
  deal: Deal;
  roles: Set<Role>;
  address: string | null;
  now: number;
  busy: string | null;
  run: Run;
  id: bigint;
  connect: () => void;
}) {
  const { deal, roles, address, now, busy, run, id, connect } = props;
  const expired = now > Number(deal.fund_by);
  const mayFund = address && !expired && (deal.client ? deal.client === address : roles.size === 0);
  return (
    <section className="panel stack" aria-labelledby="fund-title">
      <h2 id="fund-title">Pay the deposit</h2>
      <p>
        Paying moves {xlm(deal.total)} into the contract. Your wallet will ask you to sign a call that names this payout
        address and this total. Compare both with what the provider told you in person before you sign.
      </p>
      <dl className="rules">
        <dt>Payout address</dt>
        <dd>
          <Address value={deal.payout} />
        </dd>
        <dt>Total</dt>
        <dd>{xlm(deal.total)}</dd>
        <dt>Pay by</dt>
        <dd>
          {dateTime(deal.fund_by)} ({until(deal.fund_by, now)})
        </dd>
      </dl>
      {expired && <p className="notice">The payment window has closed. The provider can create a new deal.</p>}
      <div className="actions">
        {!address && !expired && (
          <button type="button" className="button" onClick={connect}>
            Connect wallet
          </button>
        )}
        {mayFund && (
          <button
            type="button"
            className="button"
            aria-busy={busy === "fund"}
            disabled={!!busy}
            onClick={() =>
              run("fund", (c) => c.fund({ id, client: address!, expected_payout: deal.payout, expected_total: deal.total }))
            }
          >
            {busy === "fund" ? "Waiting for the wallet…" : `Pay ${xlm(deal.total)}`}
          </button>
        )}
        {address && !mayFund && !expired && !roles.has("provider") && (
          <p className="small muted">
            {deal.client ? "Only the client named in this deal can pay it." : "An account that already holds a role in this deal cannot pay it."}
          </p>
        )}
        {roles.has("provider") && (
          <button type="button" className="button secondary" aria-busy={busy === "cancel"} disabled={!!busy} onClick={() => run("cancel", (c) => c.cancel_unfunded({ id }))}>
            Withdraw this deal
          </button>
        )}
      </div>
    </section>
  );
}

function RouteChangeBanner(props: {
  deal: Deal;
  roles: Set<Role>;
  now: number;
  busy: string | null;
  connected: boolean;
  run: Run;
  id: bigint;
  address: string | null;
}) {
  const { deal, roles, now, busy, connected, run, id, address } = props;
  const [typed, setTyped] = useState("");
  const proposed = deal.pending_payout!;
  const at = deal.pending_payout_at === null ? null : Number(deal.pending_payout_at);
  const party = roles.has("client") || roles.has("provider");
  const matches = typed.trim() === proposed;
  return (
    <section className="notice stack" aria-labelledby="route-title" role="region">
      <h2 id="route-title">A change of payout address is pending</h2>
      <p>
        The provider asked to send future payments to a new address.{" "}
        {at === null
          ? "It takes effect only if the client confirms it, and then after a waiting period."
          : now >= at
            ? "The client confirmed it and the waiting period is over. Anyone can now apply it. Until someone does, either side can still cancel it."
            : `The client confirmed it. It can be applied from ${dateTime(at)} (${until(at, now)}). Either side can still cancel it.`}
      </p>
      <Address value={proposed} label="Proposed payout address" />
      <p>
        <strong>If you did not agree to this change face to face or by video with someone you know, cancel it.</strong>
      </p>
      {connected && (
        <div className="stack">
          {roles.has("client") && at === null && (
            <div className="inline-form">
              <div className="field">
                <label htmlFor="confirm-address">To confirm, paste the address the provider gave you directly</label>
                <input id="confirm-address" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-invalid={typed !== "" && !matches} />
                {typed !== "" && !matches && <span className="field-error">This does not match the proposed address.</span>}
              </div>
              <button type="button" className="button" disabled={!matches || !!busy} aria-busy={busy === "confirm"} onClick={() => run("confirm", (c) => c.confirm_route({ id, new_payout: proposed }))}>
                Confirm the new address
              </button>
            </div>
          )}
          <div className="actions">
            {party && (
              <button type="button" className="button secondary" disabled={!!busy} aria-busy={busy === "cancel-route"} onClick={() => run("cancel-route", (c) => c.cancel_route({ id, by: address! }))}>
                Cancel the change
              </button>
            )}
            {at !== null && now >= at && (
              <button type="button" className="button" disabled={!!busy} aria-busy={busy === "apply"} onClick={() => run("apply", (c) => c.apply_route({ id }))}>
                Apply the change
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function CancelPanel(props: {
  deal: Deal;
  now: number;
  busy: string | null;
  run: Run;
  id: bigint;
  nameOf: (index: number) => string;
}) {
  const { deal, now, busy, run, id, nameOf } = props;
  const [confirming, setConfirming] = useState(false);
  const preview = cancelPreview(deal, now);
  if (!preview) return null;
  return (
    <section className="panel stack" aria-labelledby="cancel-title">
      <h2 id="cancel-title">Cancel the deal</h2>
      <p>
        You can end the deal now. Each stage not yet delivered is settled at once by the cancellation terms below.
        Delivered, approved and frozen stages are not affected.
      </p>
      <dl className="rules">
        {preview.lines.map((l) => (
          <Fragment key={l.index}>
            <dt>{nameOf(l.index)}</dt>
            <dd>
              {xlm(l.toClient)} back to you, {xlm(l.toProviderSide)} fee to the provider side
              {l.overdue && ". The delivery deadline has passed, so there is no fee"}
            </dd>
          </Fragment>
        ))}
        <dt>Back to you in total</dt>
        <dd>{xlm(preview.toClient)}</dd>
      </dl>
      {confirming ? (
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={!!busy}
            aria-busy={busy === "cancel_deal"}
            onClick={() => run("cancel_deal", (c) => c.cancel_deal({ id }))}
          >
            {busy === "cancel_deal" ? "Waiting for the wallet…" : `Yes, cancel and get back ${xlm(preview.toClient)}`}
          </button>
          <button type="button" className="button secondary" disabled={!!busy} onClick={() => setConfirming(false)}>
            Keep the deal
          </button>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="button secondary" onClick={() => setConfirming(true)}>
            Cancel the deal
          </button>
        </div>
      )}
    </section>
  );
}

function StageCard(props: {
  deal: Deal;
  st: Stage;
  index: number;
  name: string;
  roles: Set<Role>;
  connected: boolean;
  now: number;
  busy: string | null;
  onAction: (action: StageActionId, bps?: number) => void;
}) {
  const { deal, st, index, name, roles, connected, now, busy, onAction } = props;
  const view = stageView(deal, st, now);
  const actions = stageActions(deal, st, roles, connected, now);
  const offer = offerText(deal, st);
  const [splitFor, setSplitFor] = useState<"offer" | "resolve" | null>(null);
  const [share, setShare] = useState("");
  const shareBps = parseShare(share);
  const titleId = `stage-${index}-title`;

  return (
    <li className="stage" aria-labelledby={titleId}>
      <div className="stage-head">
        <h3 id={titleId}>{name}</h3>
        <span className="status-tag" data-tone={view.tone}>
          {view.status}
        </span>
      </div>
      <p className="stage-amount">{xlm(st.amount)}</p>
      <div className="stage-body">
        <p>{view.detail}</p>
        {st.status.tag === "Pending" && (
          <p className="small muted">If the client cancels before delivery: {percent(st.cancel_refund_bps)} back to the client.</p>
        )}
        {offer && <p className="muted">{offer}</p>}
        {actions.length > 0 && (
          <div className="actions">
            {actions.map((a) => (
              <button
                key={a.id}
                type="button"
                className={a.primary ? "button" : "button secondary"}
                disabled={!!busy}
                aria-busy={busy === `stage-${index}-${a.id}`}
                aria-expanded={a.id === "offer" || a.id === "resolve" ? splitFor === a.id : undefined}
                onClick={() => (a.id === "offer" || a.id === "resolve" ? setSplitFor(splitFor === a.id ? null : a.id) : onAction(a.id))}
              >
                {busy === `stage-${index}-${a.id}` ? "Waiting for the wallet…" : a.label}
              </button>
            ))}
          </div>
        )}
        {splitFor && (
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (shareBps !== null) onAction(splitFor, shareBps);
            }}
          >
            <div className="field">
              <label htmlFor={`share-${index}`}>Provider side share, in percent</label>
              <input id={`share-${index}`} inputMode="decimal" value={share} onChange={(e) => setShare(e.target.value)} aria-invalid={share !== "" && shareBps === null} aria-describedby={`share-${index}-hint`} />
              <span className="hint" id={`share-${index}-hint`}>
                {shareBps === null
                  ? "A number from 0 to 100. The rest goes back to the client."
                  : `${xlm(splitAmount(st.amount, shareBps))} to the provider side, ${xlm(st.amount - splitAmount(st.amount, shareBps))} to the client.`}
              </span>
            </div>
            <button type="submit" className="button" disabled={shareBps === null || !!busy}>
              {splitFor === "offer" ? "Send the offer" : "Split the stage"}
            </button>
          </form>
        )}
      </div>
    </li>
  );
}

function parseShare(text: string): number | null {
  const t = text.trim().replace(/%$/, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const bps = Math.round(Number(t) * 100);
  return bps >= 0 && bps <= 10_000 ? bps : null;
}

function splitAmount(amount: bigint, bps: number): bigint {
  return (amount / 10_000n) * BigInt(bps) + ((amount % 10_000n) * BigInt(bps)) / 10_000n;
}

function stageCall(c: ReturnType<typeof signed>, action: StageActionId, id: bigint, stage: number, address: string, bps: number | undefined, st: Stage) {
  switch (action) {
    case "deliver":
      return c.mark_delivered({ id, stage });
    case "approve":
      return c.approve({ id, stage });
    case "freeze":
      return c.freeze({ id, stage });
    case "release":
      return c.release({ id, stage });
    case "claim_refund":
      return c.claim_refund({ id, stage });
    case "refund_stage":
      return c.refund_stage({ id, stage });
    case "accept":
      return c.accept_settlement({ id, stage, by: address, provider_bps: st.offer_bps });
    case "offer":
      return c.offer_settlement({ id, stage, by: address, provider_bps: bps ?? 0 });
    case "resolve":
      return c.resolve({ id, stage, provider_bps: bps ?? 0 });
  }
}

