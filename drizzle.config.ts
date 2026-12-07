import { defineConfig } from "drizzle-kit";

// লোকালে .env.local থেকে DATABASE_URL পড়বে; Vercel/CI-তে env আগে থেকেই থাকে।
try {
  process.loadEnvFile(".env.local");
} catch {
  /* ফাইল না থাকলে সমস্যা নেই */
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
  strict: true,
});
