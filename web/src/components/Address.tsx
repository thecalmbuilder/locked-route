import { EXPLORER } from "../config";
import { CopyButton } from "./CopyButton";

/** A full Stellar address with copy and explorer links. Never shortened: the point of the page is that people can compare it. */
export function Address({ value, label }: { value: string; label?: string }) {
  const kind = value.startsWith("C") ? "contract" : "account";
  return (
    <div className="address-row">
      <code className="address selectable" aria-label={label}>
        {value}
      </code>
      <CopyButton text={value} label="Copy" className="link-button small" failHint="Could not copy. Select the address and copy it." />
      <a className="small" href={`${EXPLORER}/${kind}/${value}`}>
        View on explorer
      </a>
    </div>
  );
}
