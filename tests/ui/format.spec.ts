import { describe, expect, it } from "vitest";
import { isoTimestamp } from "../../src/db/sql.js";
import { formatTimestamp } from "../../src/ui/format.js";

describe("formatTimestamp", () => {
  it("formats the API's ISO timestamps (made from host Postgres text) as a local date and time", () => {
    const iso = isoTimestamp("2026-10-21 09:51:15.83+00");
    const expected = new Date(Date.UTC(2026, 9, 21, 9, 51, 15, 830)).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    expect(formatTimestamp(iso)).toBe(expected);
  });

  it("shows text that is not a date as it is, and nothing for no value", () => {
    expect(formatTimestamp("soon")).toBe("soon");
    expect(formatTimestamp(null)).toBe("");
  });
});
