import postgres from "postgres";
import {
  drizzle as drizzlePg,
  type PostgresJsDatabase,
} from "drizzle-orm/postgres-js";
import { drizzle as drizzleNetlify } from "drizzle-orm/netlify-db";
import * as schema from "./schema.js";

type AppDb = PostgresJsDatabase<typeof schema>;

let cachedDb: AppDb | null = null;

function initDb(): AppDb {
  if (cachedDb) return cachedDb;

  const supabaseOrPgUrl =
    process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;

  if (supabaseOrPgUrl) {
    // prepare: false is required when connecting through Supabase Transaction Pooler (PgBouncer port 6543)
    const client = postgres(supabaseOrPgUrl, {
      prepare: false,
      ssl: supabaseOrPgUrl.includes("localhost") ? false : "require",
      max: 5,
    });
    cachedDb = drizzlePg({ client, schema });
    return cachedDb;
  }

  if (process.env.NETLIFY_DB_URL) {
    cachedDb = drizzleNetlify({ schema }) as unknown as AppDb;
    return cachedDb;
  }

  throw new Error(
    "Database not configured. Set SUPABASE_DB_URL (or DATABASE_URL) in environment variables."
  );
}

export const db: AppDb = new Proxy({} as AppDb, {
  get(_target, prop, receiver) {
    const instance = initDb();
    const value = Reflect.get(instance as object, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
