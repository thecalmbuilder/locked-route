import { useState } from "react";
import { EXPLORER } from "../config";

/** A full Stellar address with copy and explorer links. Never shortened: the point of the page is that people can compare it. */
export function Address({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const kind = value.startsWith("C") ? "contract" : "account";
  return (
    <div className="address-row">
      <code className="address" aria-label={label}>
        {value}
      </code>
      <button
        type="button"
        className="button quiet small"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <a className="small" href={`${EXPLORER}/${kind}/${value}`}>
        View on explorer
      </a>
    </div>
  );
}
