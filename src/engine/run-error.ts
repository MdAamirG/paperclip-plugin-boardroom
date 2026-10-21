/**
 * The failure text a failed Turn shows: the host run's own error (`heartbeat_runs.error`, which the
 * host also puts in its run status live event and run event payloads), made fit for one line.
 */

/** A run error is cut to this many characters (with an ellipsis), so a stack trace does not flood the page. */
export const RUN_ERROR_MAX_CHARS = 500;

/** The run error on one line and at most `RUN_ERROR_MAX_CHARS` long, or null when there is no text. */
export function runErrorText(error: unknown): string | null {
  if (typeof error !== "string") return null;
  const text = error.replace(/\s+/g, " ").trim();
  if (text === "") return null;
  return text.length > RUN_ERROR_MAX_CHARS ? `${text.slice(0, RUN_ERROR_MAX_CHARS - 1).trimEnd()}…` : text;
}
