import type { PluginDatabaseClient } from "@paperclipai/plugin-sdk";

/**
 * Shared plumbing for the data-access functions.
 *
 * Host rules every function follows:
 * - `ctx.db.query` runs one SELECT; `ctx.db.execute` runs one INSERT, UPDATE or DELETE and returns
 *   only a row count, so an insert is followed by a SELECT to read the row back.
 * - Every statement filters on `company_id`: plugin SQL is not company-filtered by the host.
 * - A failed statement reaches the plugin only as drizzle's `Failed query: ...` message, with no
 *   constraint name. Inserts that can conflict use `ON CONFLICT ... DO NOTHING` and report the
 *   conflict as `null` (row count 0) instead of relying on the error.
 * - Parameters are bound by drizzle's `sql` template, which expands a JS array into a list. Never
 *   pass an array; pass a JSON string and unpack it in SQL (see `uuidArrayFromJson`).
 */

export type Db = PluginDatabaseClient;
export type Row = Record<string, unknown>;

export const TABLE_NAMES = ["rooms", "room_participants", "room_messages", "rounds", "turns", "work_links"] as const;
export type TableName = (typeof TABLE_NAMES)[number];

/** Fully qualified table name in the host-provided namespace. */
export function table(db: Db, name: TableName): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(db.namespace)) throw new Error(`Unsafe plugin namespace: ${db.namespace}`);
  return `${db.namespace}.${name}`;
}

/** SQL that turns a JSON-array parameter into an ordered `uuid[]`. */
export function uuidArrayFromJson(placeholder: string): string {
  return `ARRAY(SELECT e::uuid FROM jsonb_array_elements_text(${placeholder}::jsonb) WITH ORDINALITY AS a(e, n) ORDER BY n)`;
}

export async function selectOne<T>(db: Db, sql: string, params: unknown[], map: (row: Row) => T): Promise<T | null> {
  const rows = await db.query<Row>(sql, params);
  return rows[0] ? map(rows[0]) : null;
}

export async function selectMany<T>(db: Db, sql: string, params: unknown[], map: (row: Row) => T): Promise<T[]> {
  const rows = await db.query<Row>(sql, params);
  return rows.map(map);
}

// Rows arrive as JSON: int4 as numbers, bigint as strings, and timestamps as Postgres text (see
// `isoTimestamp`). Map every timestamp column with `isoTimestamp`, never with `str`.
export const str = (value: unknown): string => String(value);
export const strOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
export const num = (value: unknown): number => Number(value);

// `YYYY-MM-DD HH:MM:SS[.fraction][offset]`, with a space (Postgres text) or `T` (ISO). The offset
// is `Z`, `±HH`, `±HH:MM` or `±HH:MM:SS` (Postgres prints only the parts that are not zero).
const TIMESTAMP_TEXT =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?(?::?(\d{2}))?)?$/;

/**
 * A timestamp column as ISO 8601 UTC with milliseconds (`2026-10-21T09:51:15.830Z`), the only form
 * the plugin API returns.
 *
 * The host runs plugin SQL through drizzle's postgres-js driver, which installs a pass-through
 * parser for the date/time types, so a `timestamptz` arrives as Postgres text in the database
 * session's TimeZone (`2026-10-21 09:51:15.83+00`, `2026-10-21 15:21:15.83+05:30`), not as a Date
 * or ISO string. This also accepts an ISO string and a Date. Microseconds are truncated to
 * milliseconds; text without an offset (`timestamp without time zone`) is read as UTC. Text that is
 * not a date (`infinity`) is returned unchanged rather than failing the request.
 */
export function isoTimestamp(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  const text = String(value);
  const m = TIMESTAMP_TEXT.exec(text);
  if (!m) return text;
  const [, year, month, day, hour, minute, second, fraction, zulu, sign, offH, offM, offS] = m;
  const millis = Number((fraction ?? "").padEnd(3, "0").slice(0, 3));
  const date = new Date(0);
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  date.setUTCHours(Number(hour), Number(minute), Number(second), millis);
  if (!zulu && sign) {
    const offsetSeconds = Number(offH) * 3600 + Number(offM ?? 0) * 60 + Number(offS ?? 0);
    date.setTime(date.getTime() - (sign === "-" ? -1 : 1) * offsetSeconds * 1000);
  }
  return Number.isNaN(date.getTime()) ? text : date.toISOString();
}

export const isoTimestampOrNull = (value: unknown): string | null =>
  value === null || value === undefined ? null : isoTimestamp(value);

export function stringArray(value: unknown): string[] {
  const parsed = typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  return Array.isArray(parsed) ? parsed.map(String) : [];
}
