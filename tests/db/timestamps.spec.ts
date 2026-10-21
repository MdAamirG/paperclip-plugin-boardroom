import { describe, expect, it } from "vitest";
import { isoTimestamp, isoTimestampOrNull } from "../../src/db/sql.js";

/**
 * The real host runs plugin SQL through drizzle's postgres-js driver, which hands timestamptz
 * columns back as Postgres text in the session TimeZone. Every timestamp the plugin returns must
 * be ISO 8601 UTC with milliseconds, whatever form the row carried.
 */
describe("isoTimestamp", () => {
  it.each([
    ["2026-10-21 09:51:15.83+00", "2026-10-21T09:51:15.830Z"],
    ["2026-10-21 09:51:15+00", "2026-10-21T09:51:15.000Z"],
    ["2026-10-21 09:51:15.830123+00", "2026-10-21T09:51:15.830Z"],
    ["2026-10-21 09:51:15.8309+00", "2026-10-21T09:51:15.830Z"],
    ["2026-10-21 15:21:15.83+05:30", "2026-10-21T09:51:15.830Z"],
    ["2026-10-21 04:51:15.83-05", "2026-10-21T09:51:15.830Z"],
    ["2026-10-21 00:30:00-09:30", "2026-10-21T10:00:00.000Z"],
    ["2026-10-21 09:52:30.5+00:01:15", "2026-10-21T09:51:15.500Z"],
    ["2026-01-01 03:00:00+05", "2025-12-31T22:00:00.000Z"],
    // timestamp without time zone is read as UTC.
    ["2026-10-21 09:51:15.83", "2026-10-21T09:51:15.830Z"],
  ])("turns Postgres text %s into %s", (input, expected) => {
    expect(isoTimestamp(input)).toBe(expected);
  });

  it.each([
    ["2026-10-21T09:51:15.830Z", "2026-10-21T09:51:15.830Z"],
    ["2026-10-21T09:51:15Z", "2026-10-21T09:51:15.000Z"],
    ["2026-10-21T15:21:15.830+05:30", "2026-10-21T09:51:15.830Z"],
  ])("normalises an ISO string %s to %s", (input, expected) => {
    expect(isoTimestamp(input)).toBe(expected);
  });

  it("accepts a Date", () => {
    expect(isoTimestamp(new Date(Date.UTC(2026, 9, 21, 9, 51, 15, 830)))).toBe("2026-10-21T09:51:15.830Z");
  });

  it("returns text it cannot read as a date unchanged rather than failing the request", () => {
    expect(isoTimestamp("infinity")).toBe("infinity");
    expect(isoTimestamp("not a date")).toBe("not a date");
  });

  it("keeps null and undefined as null in the nullable form", () => {
    expect(isoTimestampOrNull(null)).toBeNull();
    expect(isoTimestampOrNull(undefined)).toBeNull();
    expect(isoTimestampOrNull("2026-10-21 09:51:15.83+00")).toBe("2026-10-21T09:51:15.830Z");
  });
});
