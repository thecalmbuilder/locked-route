import { useEffect, useState } from "react";
import { copyText } from "../lib/clipboard";

type State = "idle" | "copied" | "failed";

/** A copy button that confirms the copy, or says how to copy by hand. */
export function CopyButton(props: { text: string; label: string; className: string; failHint: string }) {
  const { text, label, className, failHint } = props;
  const [state, setState] = useState<State>("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), state === "copied" ? 2_000 : 6_000);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <>
      <button type="button" className={className} onClick={async () => setState((await copyText(text)) ? "copied" : "failed")}>
        {state === "copied" ? "Copied" : label}
      </button>
      <span className="small muted" role="status">
        {state === "failed" ? failHint : ""}
      </span>
    </>
  );
}
