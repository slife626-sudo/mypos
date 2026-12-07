/**
 * প্রথমবার সেটআপ: `npm run db:push` এর পরে `npm run db:seed`
 * - সব ফাংশন কোড (পারমিশন) টেবিলে বসায়/আপডেট করে
 * - "Administrator" রোল তৈরি করে সব ফাংশন দেয়
 * - একটা ডিফল্ট কোম্পানি ও ওয়্যারহাউস
 * - SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD দিয়ে সুপার-অ্যাডমিন ইউজার
 * বারবার চালালেও সমস্যা নেই (idempotent)।
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "./index";
import { companies, functionCodes, roleFunctions, roles, userRoles, users, warehouses, userCompanies, userWarehouses } from "./schema";
import { FUNCTIONS } from "../lib/permissions";

async function main() {
  // ১. ফাংশন কোড
  for (const f of FUNCTIONS) {
    await db
      .insert(functionCodes)
      .values({ code: f.code, module: f.module, nameEn: f.name.en, nameBn: f.name.bn })
      .onConflictDoUpdate({
        target: functionCodes.code,
        set: { module: f.module, nameEn: f.name.en, nameBn: f.name.bn },
      });
  }
  console.log(`✓ ${FUNCTIONS.length}টি ফাংশন কোড`);

  // ২. Administrator রোল
  await db.insert(roles).values({ name: "Administrator", description: "Full access" }).onConflictDoNothing();
  const [admin] = await db.select().from(roles).where(eq(roles.name, "Administrator"));
  await db
    .insert(roleFunctions)
    .values(FUNCTIONS.map((f) => ({ roleId: admin.id, functionCode: f.code })))
    .onConflictDoNothing();
  console.log("✓ Administrator রোল");

  // ৩. ডিফল্ট কোম্পানি ও ওয়্যারহাউস
  await db.insert(companies).values({ code: "WIL", name: "WIL", nameBn: "ডব্লিউআইএল" }).onConflictDoNothing();
  const [company] = await db.select().from(companies).where(eq(companies.code, "WIL"));
  await db
    .insert(warehouses)
    .values({ code: "RANIBAZAR", name: "WIL RaniBazar", companyId: company.id })
    .onConflictDoNothing();
  const [wh] = await db.select().from(warehouses).where(eq(warehouses.code, "RANIBAZAR"));
  console.log("✓ কোম্পানি ও ওয়্যারহাউস");

  // ৪. সুপার-অ্যাডমিন
  const username = process.env.SEED_ADMIN_USERNAME || "admin";
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error("SEED_ADMIN_PASSWORD কমপক্ষে ৮ অক্ষরের দিন (.env.local-এ)");
  }
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
  let userId: number;
  if (existing.length) {
    userId = existing[0].id;
    console.log(`• ইউজার "${username}" আগে থেকেই আছে — পাসওয়ার্ড বদলানো হয়নি`);
  } else {
    const [u] = await db
      .insert(users)
      .values({
        username,
        fullName: "Administrator",
        passwordHash: await bcrypt.hash(password, 10),
        isSuperadmin: true,
      })
      .returning({ id: users.id });
    userId = u.id;
    console.log(`✓ সুপার-অ্যাডমিন "${username}" তৈরি হয়েছে`);
  }
  await db.insert(userRoles).values({ userId, roleId: admin.id }).onConflictDoNothing();
  await db.insert(userCompanies).values({ userId, companyId: company.id }).onConflictDoNothing();
  await db.insert(userWarehouses).values({ userId, warehouseId: wh.id }).onConflictDoNothing();

  console.log("সম্পন্ন ✔");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
