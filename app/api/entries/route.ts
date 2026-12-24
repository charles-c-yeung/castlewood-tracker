import { env } from "cloudflare:workers";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";

export const dynamic = "force-dynamic";

const children = z.enum(["Emerson", "Annabelle"]);
const people = z.enum(["Emerson", "Annabelle", "Charles", "Sara"]);
const date = z.string().regex(/^\d{4}-\d\d-\d\d$/).refine(value => {
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const base = z.object({ id: z.string().uuid(), date });
const cents = z.number().int().min(0).max(9_999_999);
const note = z.string().trim().max(300).optional();
const unique = (values: string[]) => values.length === new Set(values).size;
const entrySchema = z.union([
  base.extend({ kind: z.literal("buy"), count: z.number().int().min(1).max(999), pool: z.enum(["tennis", "fitness"]), cents, note }),
  base.extend({
    kind: z.literal("tennis"), type: z.literal("class"),
    people: z.array(children).min(1).max(2).refine(unique), note,
  }),
  base.extend({
    kind: z.literal("tennis"), type: z.enum(["clinic", "group", "private", "fee"]),
    people: z.array(people).max(4).refine(unique), cents, note,
  }),
  base.extend({kind: z.literal("fitness"), type: z.literal("class"), people: z.array(people).min(1).max(4).refine(unique), note}),
  base.extend({kind: z.literal("fitness"), type: z.enum(["paid", "private", "fee"]), cents, note, people: z.array(people).max(4).refine(unique)}),
  base.extend({kind: z.enum(["social", "dining"]), name: z.string().trim().min(1).max(70), cents}),
]);

function reply(body: unknown, status = 200) {
  return Response.json(body, {status, headers: {"Cache-Control": "private, no-store"}});
}

async function list(db: D1Database, owner: string) {
  const result = await db.prepare(
    "SELECT payload FROM entries WHERE owner = ? AND deleted = 0 ORDER BY date, rowid"
  ).bind(owner).all<{payload: string}>();
  return result.results.map(row => JSON.parse(row.payload));
}

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return reply({error: "Sign in to access your tracker."}, 401);
  try {
    if (!env.DB) throw new Error("Missing DB");
    return reply({entries: await list(env.DB, user.userId)});
  } catch {
    return reply({error: "Unable to load entries. Try again."}, 503);
  }
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return reply({error: "Sign in to save entries."}, 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return reply({error: "Expected a JSON entry."}, 415);
  }
  const input = await request.json().catch(() => null);
  const result = entrySchema.safeParse(input);
  if (!result.success) return reply({error: "Review the entry fields and try again."}, 400);
  const entry = result.data;
  const delta = entry.kind === "buy" ? entry.count :
    (entry.kind === "tennis" || entry.kind === "fitness") && entry.type === "class" ? -entry.people.length : 0;
  const pool = entry.kind === "buy" ? entry.pool : entry.kind === "fitness" ? "fitness" : "tennis";
  const owner = user.userId;
  const payload = JSON.stringify(entry);
  try {
    const db = env.DB;
    if (!db) throw new Error("Missing DB");
    // Check all affected daily running balances in the same statement as the write.
    // Purchases dated on the same day can fund that day's classes.
    const [write, existing] = await db.batch<{payload: string}>([
      db.prepare(`
        INSERT INTO entries (id, owner, date, pass_delta, payload)
        SELECT ?1, ?2, ?3, ?4, ?5
        WHERE ?4 >= 0 OR NOT EXISTS (
          SELECT 1 FROM (
            SELECT SUM(SUM(delta)) OVER (ORDER BY date) AS balance
            FROM (
              SELECT date, pass_delta AS delta FROM entries WHERE owner = ?2 AND deleted = 0 AND (CASE WHEN json_extract(payload, '$.kind') = 'fitness' OR json_extract(payload, '$.pool') = 'fitness' THEN 'fitness' ELSE 'tennis' END) = ?6
              UNION ALL SELECT ?3, ?4
            ) GROUP BY date
          ) WHERE balance < 0
        )
        ON CONFLICT(id) DO NOTHING
      `).bind(entry.id, owner, entry.date, delta, payload, pool),
      db.prepare("SELECT payload FROM entries WHERE id = ? AND owner = ?").bind(entry.id, owner)
    ]);
    if (!write.meta.changes && existing.results[0]?.payload !== payload) {
      return reply({error: "Add a pass purchase dated on or before the attendance, then try again."}, 409);
    }
    return reply({entries: await list(db, owner)}, 201);
  } catch {
    return reply({error: "Unable to save right now. Try again."}, 503);
  }
}

const visibilitySchema = z.object({id: z.string().uuid(), deleted: z.boolean()});

export async function PATCH(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return reply({error: "Sign in to update entries."}, 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return reply({error: "Expected a JSON entry update."}, 415);
  }
  const result = visibilitySchema.safeParse(await request.json().catch(() => null));
  if (!result.success) return reply({error: "Choose an entry to update."}, 400);
  const {id, deleted} = result.data;
  const owner = user.userId;
  const flag = Number(deleted);

  try {
    const db = env.DB;
    if (!db) throw new Error("Missing DB");
    // Evaluate the resulting balance on every date before changing visibility.
    // Retrying the same action sets the same state.
    const [, existing] = await db.batch<{deleted: number}>([
      db.prepare(`
        UPDATE entries SET deleted = ?3
        WHERE id = ?1 AND owner = ?2 AND deleted != ?3
          AND NOT EXISTS (
            SELECT 1 FROM (
              SELECT SUM(SUM(pass_delta)) OVER (PARTITION BY CASE WHEN json_extract(payload, '$.kind') = 'fitness' OR json_extract(payload, '$.pool') = 'fitness' THEN 'fitness' ELSE 'tennis' END ORDER BY date) AS balance
              FROM entries
              WHERE owner = ?2 AND ((id != ?1 AND deleted = 0) OR (id = ?1 AND ?3 = 0))
              GROUP BY CASE WHEN json_extract(payload, '$.kind') = 'fitness' OR json_extract(payload, '$.pool') = 'fitness' THEN 'fitness' ELSE 'tennis' END, date
            ) WHERE balance < 0
          )
      `).bind(id, owner, flag),
      db.prepare("SELECT deleted FROM entries WHERE id = ? AND owner = ?").bind(id, owner)
    ]);
    const row = existing.results[0];
    if (!row) return reply({error: "Entry not found."}, 404);
    if (row.deleted !== flag) {
      return reply({error: "This change would leave a negative pass balance. Adjust the related pass purchase or class first."}, 409);
    }
    return reply({entries: await list(db, owner)});
  } catch {
    return reply({error: "Unable to update the entry right now. Try again."}, 503);
  }
}
