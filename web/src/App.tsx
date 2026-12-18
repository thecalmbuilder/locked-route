import { NavLink, Route, Routes, Link } from "react-router-dom";
import { Home } from "./pages/Home";
import { NewDeal } from "./pages/NewDeal";
import { DealPage } from "./pages/DealPage";
import { NotFound } from "./pages/NotFound";
import { WalletButton } from "./components/WalletButton";
import { LockIcon } from "./components/LockIcon";
import { CONTRACT_ID, EXPLORER, REPO_URL } from "./config";
import { shortAddress } from "./lib/format";

export function App() {
  return (
    <>
      <div className="banner" role="note">
        Testnet demo. No real money.
      </div>
      <header className="site-header">
        <div className="container">
          <Link to="/" className="wordmark">
            <LockIcon size={18} />
            Locked Route
          </Link>
          <nav className="site-nav" aria-label="Main">
            <NavLink to="/new">New deal</NavLink>
            <WalletButton />
          </nav>
        </div>
      </header>
      <main>
        <div className="container">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/new" element={<NewDeal />} />
            <Route path="/deal/:id" element={<DealPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </div>
      </main>
      <footer className="site-footer">
        <div className="container">
          <span>
            Contract{" "}
            <a href={`${EXPLORER}/contract/${CONTRACT_ID}`} title={CONTRACT_ID}>
              {shortAddress(CONTRACT_ID)}
            </a>{" "}
            on Stellar testnet
          </span>
          <a href={REPO_URL}>Source code</a>
        </div>
      </footer>
    </>
  );
}
