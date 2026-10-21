/**
 * Every timestamp in every API response is ISO 8601 UTC (`2026-10-21T09:51:15.830Z`).
 *
 * The real host hands `timestamptz` columns to the plugin as Postgres text in the database
 * session's TimeZone (`2026-10-21 09:51:15.83+00`), and the harness does the same. The session
 * TimeZone is set to a half-hour offset here, so a timestamp that is passed through, or converted
 * without its offset, fails both the format check and the "close to now" check.
 */
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  CreateWorkResponse,
  MessageListResponse,
  RoomCostsResponse,
  RoomDetail,
  RoomListResponse,
  RoundListResponse,
  SendMessageResponse,
} from "../../src/api/types.js";
import { listRounds, listTurns } from "../../src/db/index.js";
import { createBoardroomHarness, type BoardroomHarness } from "../support/harness.js";

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

let harness: BoardroomHarness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

/** Every `...At` / `at` field in a response body, with its path. */
function timestampFields(value: unknown, path = "$", out: Array<[string, unknown]> = []): Array<[string, unknown]> {
  if (Array.isArray(value)) value.forEach((item, i) => timestampFields(item, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (key === "at" || /At$/.test(key)) out.push([`${path}.${key}`, child]);
      else timestampFields(child, `${path}.${key}`, out);
    }
  }
  return out;
}

/** Each timestamp is null or ISO UTC within a few minutes of now; returns the non-null paths. */
function expectIsoTimestamps(body: unknown): string[] {
  const seen: string[] = [];
  for (const [path, value] of timestampFields(body)) {
    if (value === null) continue;
    expect(value, path).toMatch(ISO_UTC);
    expect(Math.abs(Date.parse(value as string) - Date.now()), path).toBeLessThan(5 * 60_000);
    seen.push(path.replace(/\[\d+\]/g, "[]"));
  }
  return seen;
}

describe("timestamps in API responses", () => {
  it("are ISO 8601 UTC in every view when the database hands back Postgres text with a non-UTC offset", async () => {
    harness = await createBoardroomHarness({ everyCompanyConfigured: true });
    const h = harness;
    await h.pg.exec("SET TimeZone = 'Asia/Kolkata'");
    // Precondition: the plugin really receives Postgres text with the +05:30 offset.
    const [probe] = await h.ctx.db.query<{ now: unknown }>("SELECT now() AS now");
    expect(probe!.now).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?\+05:30$/);

    const company = await h.seedCompany({ agents: ["CEO"] });
    const owner = company.members.owner;
    const ceo = company.agents[0]!;
    const q = { companyId: company.id };
    const seen = new Set<string>();
    const check = (body: unknown) => expectIsoTimestamps(body).forEach((p) => seen.add(p));

    const created = await h.request<RoomDetail>("POST", "/rooms", {
      body: { companyId: company.id, title: "Raise prices?", topic: "Should we?", agentIds: [ceo.id] },
      actor: owner,
    });
    expect(created.status).toBe(201);
    check(created.body);
    const roomId = created.body.room.id;

    const sent = await h.request<SendMessageResponse>("POST", `/rooms/${roomId}/messages`, {
      body: { companyId: company.id, idempotencyKey: randomUUID(), body: "@CEO should we?", mentions: [ceo.id] },
      actor: owner,
    });
    expect(sent.status).toBe(201);
    check(sent.body);

    // The CEO replies; the Round completes.
    const record = h.sessionSends[0]!;
    h.simulateSessionEvent(record.sessionId, { runId: record.runId!, seq: 1, eventType: "done", stream: null, message: "Yes.", payload: null });
    await vi.waitFor(async () => {
      const [round] = await listRounds(h.ctx.db, company.id, roomId);
      expect(round?.status).toBe("completed");
      const turns = await listTurns(h.ctx.db, company.id, round!.id);
      expect(turns.every((t) => t.status === "finished" && !t.hostPending)).toBe(true);
    });

    const decided = await h.request<RoomDetail>("PATCH", `/rooms/${roomId}/decision`, {
      body: { companyId: company.id, decisionMd: "Raise by 5 percent." },
      actor: owner,
    });
    expect(decided.status).toBe(200);
    check(decided.body);

    const work = await h.request<CreateWorkResponse>("POST", `/rooms/${roomId}/work`, {
      body: { companyId: company.id, title: "Update the price list" },
      actor: owner,
    });
    expect(work.status).toBe(201);
    check(work.body);

    const closed = await h.request<RoomDetail>("POST", `/rooms/${roomId}/close`, { body: q, actor: owner });
    expect(closed.status).toBe(200);
    check(closed.body);

    const reads = await Promise.all([
      h.request<RoomListResponse>("GET", "/rooms", { query: q, actor: owner }),
      h.request<RoomDetail>("GET", `/rooms/${roomId}`, { query: q, actor: owner }),
      h.request<RoundListResponse>("GET", `/rooms/${roomId}/rounds`, { query: q, actor: owner }),
      h.request<MessageListResponse>("GET", `/rooms/${roomId}/messages`, { query: q, actor: owner }),
      h.request<RoomCostsResponse>("GET", `/rooms/${roomId}/costs`, { query: q, actor: owner }),
    ]);
    for (const read of reads) {
      expect(read.status).toBe(200);
      check(read.body);
    }

    // Every timestamp the API has was seen, set, in at least one response.
    expect([...seen].sort()).toEqual(
      expect.arrayContaining([
        "$.room.createdAt",
        "$.room.updatedAt",
        "$.room.decisionAt",
        "$.room.closedAt",
        "$.participants[].addedAt",
        "$.decision.at",
        "$.workLinks[].createdAt",
        "$.workLink.createdAt",
        "$.message.createdAt",
        "$.messages[].createdAt",
        "$.round.createdAt",
        "$.round.updatedAt",
        "$.round.turns[].startedAt",
        "$.rounds[].createdAt",
        "$.rounds[].updatedAt",
        "$.rounds[].endedAt",
        "$.rounds[].turns[].startedAt",
        "$.rounds[].turns[].finishedAt",
        "$.rooms[].createdAt",
        "$.rooms[].updatedAt",
        "$.rooms[].lastActivityAt",
        "$.rooms[].closedAt",
        "$.rooms[].decisionAt",
      ]),
    );
  });
});
