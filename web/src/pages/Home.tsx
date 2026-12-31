import { Link } from "react-router-dom";
import { SHOWCASE_DEAL, SHOWCASE_STAGE_NAMES } from "../config";
import { LockIcon } from "../components/LockIcon";
import { stageNamesQuery } from "../lib/templates";

export function Home() {
  return (
    <div className="stack-lg">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-text">
          <h1 id="home-title">Service deposits that cannot be redirected</h1>
          <p className="lead">
            Locked Route is a digital safe for deposits you pay to someone you have never met, such as a freelancer, a
            host or an overseas seller. The money can only be paid to the people named in the deal or refunded to you, so
            a message saying “our payment details have changed” cannot redirect it.
          </p>
          <div className="actions">
            <Link className="button" to="/new">
              Create a deal
            </Link>
            <Link className="button secondary" to={`/deal/${SHOWCASE_DEAL}${stageNamesQuery(SHOWCASE_STAGE_NAMES)}`}>
              See a live deal
            </Link>
          </div>
        </div>
        <RouteFigure />
      </section>

      <section className="stack" aria-labelledby="how-title">
        <h2 id="how-title">How a deal runs</h2>
        <ol className="steps">
          <li>
            <span className="step-n">1</span>
            <h3>The provider sets the terms</h3>
            <p>
              Payout address, agent share, stages, deadlines and waiting periods. Only the payout address can change
              later: the provider proposes, the client confirms, and a waiting period set in the deal lets either side stop it.
            </p>
          </li>
          <li>
            <span className="step-n">2</span>
            <h3>The client pays the deposit</h3>
            <p>Their wallet shows the payout address and the total before they sign, so a page that swaps either is caught.</p>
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

      <section className="panel closing" aria-labelledby="who-title">
        <div className="stack">
          <h2 id="who-title">Built for deposits between strangers</h2>
          <p>
            Freelancers paid per milestone, hosts and venues that take a booking deposit, and sellers shipping orders
            abroad: anyone paid up front by a client they have never met.
          </p>
        </div>
        <Link className="button" to="/new">
          Create a deal
        </Link>
      </section>
    </div>
  );
}

/** The three exits of every deal, and the fourth that does not exist. Plain HTML so it reflows on any screen. */
function RouteFigure() {
  return (
    <section className="route" aria-labelledby="route-title">
      <h2 id="route-title" className="route-title">
        Where a deposit can go
      </h2>
      <div className="route-map">
        <div className="route-hub">
          <LockIcon size={20} />
          <div>
            <strong>Deposit held by the contract</strong>
            <span className="small muted">No admin key, no upgrade, no fee</span>
          </div>
        </div>
        <ul className="route-exits">
          <li>
            <strong>Client</strong>
            <span className="muted">Refunds</span>
          </li>
          <li>
            <strong>Payout address</strong>
            <span className="muted">Provider payments</span>
          </li>
          <li>
            <strong>Agent</strong>
            <span className="muted">A fixed share of each payment</span>
          </li>
          <li className="route-blocked">
            <strong>Any other address</strong>
            <span>Not possible. No email, phone call or edited website can add one.</span>
          </li>
        </ul>
      </div>
    </section>
  );
}
