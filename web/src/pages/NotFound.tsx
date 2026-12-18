import { Link } from "react-router-dom";

export function NotFound() {
  return (
    <div className="stack">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Go to the home page</Link> or <Link to="/new">create a deal</Link>.
      </p>
    </div>
  );
}
