import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const entries = sqliteTable("entries", {
  id: text("id").primaryKey().notNull(),
  owner: text("owner").notNull(),
  date: text("date").notNull(),
  passDelta: integer("pass_delta").notNull(),
  deleted: integer("deleted", {mode: "boolean"}).notNull().default(false),
  payload: text("payload").notNull(),
}, table => [index("entries_owner_date").on(table.owner, table.date)]);
