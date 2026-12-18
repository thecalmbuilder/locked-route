import { Link } from "react-router-dom";
import { SHOWCASE_DEAL, SHOWCASE_TEMPLATE } from "../config";

export function Home() {
  return (
    <div className="stack-lg">
      <section className="hero" aria-labelledby="home-title">
        <h1 id="home-title">Service deposits that cannot be redirected</h1>
        <p>The contract can pay only three addresses, all fixed before payment.</p>
        <div className="actions">
          <Link className="button" to="/new">
            Create a deal
          </Link>
          <Link className="button secondary" to={`/deal/${SHOWCASE_DEAL}?t=${SHOWCASE_TEMPLATE}`}>
            See a live deal
          </Link>
        </div>
      </section>

      <section className="panel stack" aria-labelledby="exits-title">
        <h2 id="exits-title">Where a deposit can go</h2>
        <RouteDiagram />
        <ul className="route-list">
          <li>
            <strong>Client</strong>: refunds
          </li>
          <li>
            <strong>Payout address</strong>: provider payments
          </li>
          <li>
            <strong>Agent</strong>: a fixed share of each payment
          </li>
        </ul>
        <p className="muted">
          No email, phone call or edited website can add a fourth address. Changing the payout address needs the
          provider to propose it, the client to confirm it, and a waiting period of days that either side can stop.
        </p>
      </section>

      <section className="stack" aria-labelledby="how-title">
        <h2 id="how-title">How a deal runs</h2>
        <ol className="steps">
          <li>
            <span className="step-n">1</span>
            <h3>The provider sets the terms</h3>
            <p>Payout address, agent share, stages, deadlines and waiting periods. None of them can change later.</p>
          </li>
          <li>
            <span className="step-n">2</span>
            <h3>The client pays the deposit</h3>
            <p>Their wallet shows the payout address and the total before they sign, so a tampered page is caught.</p>
          </li>
          <li>
            <span className="step-n">3</span>
            <h3>Each stage settles by rule</h3>
            <p>
              Approved work is paid after a short wait. A missed deadline refunds the client. Once the time is up,
              anyone can trigger either.
            </p>
          </li>
        </ol>
      </section>

      <section className="panel stack" aria-labelledby="who-title">
        <h2 id="who-title">Built for deposits between strangers</h2>
        <p>
          Investment migration advisers, clinics that treat patients from abroad, and anyone paid up front for work
          that takes months, by a client they have never met.
        </p>
      </section>
    </div>
  );
}

function RouteDiagram() {
  return (
    <svg className="route-diagram" viewBox="0 0 720 210" role="img" aria-labelledby="rd-title rd-desc">
      <title id="rd-title">The three exits</title>
      <desc id="rd-desc">
        The deposit held by the contract can go only to the client as a refund, to the provider’s payout address, or to
        the agent as a fixed share of each payment.
      </desc>
      <rect className="rd-hub" x="250" y="12" width="220" height="62" rx="10" />
      <text x="360" y="40" textAnchor="middle" fontWeight="650" fontSize="17">
        Deposit in the contract
      </text>
      <text x="360" y="60" textAnchor="middle" fontSize="13" className="muted-text">
        no admin key, no upgrade, no fee
      </text>
      <path className="rd-line" d="M300 74 V110 H120 V140" />
      <path className="rd-line" d="M360 74 V140" />
      <path className="rd-line" d="M420 74 V110 H600 V140" />
      {[
        { x: 120, title: "Client", sub: "refunds" },
        { x: 360, title: "Payout address", sub: "provider payments" },
        { x: 600, title: "Agent", sub: "fixed share of each payment" },
      ].map((exit) => (
        <g key={exit.title}>
          <rect className="rd-exit" x={exit.x - 110} y="140" width="220" height="58" rx="10" />
          <text x={exit.x} y="166" textAnchor="middle" fontWeight="650" fontSize="16">
            {exit.title}
          </text>
          <text x={exit.x} y="186" textAnchor="middle" fontSize="13" className="muted-text">
            {exit.sub}
          </text>
        </g>
      ))}
    </svg>
  );
}
