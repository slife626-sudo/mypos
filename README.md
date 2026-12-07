# WIL ERP — ধাপ ১ (ভিত্তি)

পুরনো WIL RaniBazar (PHP/CodeIgniter) সিস্টেমের নতুন সংস্করণ।
**Next.js 15 + TypeScript + Drizzle ORM + Neon Postgres**, চলবে **GitHub → Vercel** এ।

## এই ধাপে যা আছে

- লগইন/লগআউট (bcrypt পাসওয়ার্ড, ১২ ঘণ্টার httpOnly JWT কুকি)
- **ইউজার → রোল → ফাংশন** পারমিশন (পুরনো সিস্টেমের Users / Roles / Functions / Role Assignment / Function Assignment)
- ইউজারকে কোম্পানি ও ওয়্যারহাউস অ্যাসাইন (Company Assign / Warehouse Assignment)
- বাংলা/ইংরেজি UI, নেভবারের বাটনে বদলানো যায়; প্রতিটা ইউজারের নিজস্ব ডিফল্ট ভাষা
- মাস্টার ডেটা — লিস্ট, সার্চ, পেজিনেশন, যোগ/এডিট/ডিলিট:
  কোম্পানি (হায়ারার্কি), ওয়্যারহাউস, আইটেম ক্যাটাগরি, লেখক, প্রকাশনী, আইটেম, কাস্টমার, সাপ্লায়ার
- ড্যাশবোর্ড (প্রাথমিক)

## প্রথমবার চালানো (নিজের কম্পিউটারে)

Node.js 20.12 বা তার নতুন লাগবে।

```bash
npm install
cp .env.example .env.local
```

1. **Neon**: https://console.neon.tech → New Project → Region **AWS Asia Pacific (Singapore)**।
   Connection string (Pooled connection) কপি করে `.env.local`-এর `DATABASE_URL`-এ বসান।
2. `AUTH_SECRET`-এ লম্বা এলোমেলো স্ট্রিং দিন (`openssl rand -base64 32`)।
3. `SEED_ADMIN_PASSWORD` বদলান।
4. টেবিল তৈরি ও প্রাথমিক ডেটা:

```bash
npm run db:push    # স্কিমা থেকে Neon-এ টেবিল তৈরি
npm run db:seed    # ফাংশন কোড, Administrator রোল, ডিফল্ট কোম্পানি/ওয়্যারহাউস, অ্যাডমিন ইউজার
npm run dev        # http://localhost:3000
```

`admin` আর আপনার দেওয়া পাসওয়ার্ড দিয়ে লগইন করুন।

## GitHub-এ তোলা

```bash
git init
git add .
git commit -m "Phase 1: foundation"
git branch -M main
git remote add origin https://github.com/<আপনার-ইউজার>/wil-erp.git
git push -u origin main
```

`.env.local` `.gitignore`-এ আছে, তাই পাসওয়ার্ড বা DB URL GitHub-এ যাবে না।

## Vercel-এ ডিপ্লয়

1. https://vercel.com/new → GitHub রিপো Import।
2. **Environment Variables**:
   - `DATABASE_URL`: Neon-এর pooled connection string। অথবা Vercel-এর Storage ট্যাব থেকে Neon integration যোগ করলে এটা নিজে থেকেই বসে।
   - `AUTH_SECRET`: লোকালের মতো আরেকটা লম্বা এলোমেলো স্ট্রিং
   - `DEFAULT_LANG`: `bn` অথবা `en`
3. Deploy। `vercel.json`-এ ফাংশন রিজিয়ন `sin1` (সিঙ্গাপুর) দেওয়া আছে, Neon-এর রিজিয়নের কাছে থাকলে কুয়েরি দ্রুত হয়।

এরপর `main` ব্রাঞ্চে প্রতিটা push নিজে থেকেই ডিপ্লয় হবে। অন্য ব্রাঞ্চে push করলে আলাদা Preview URL পাবেন।

## ফোল্ডার কাঠামো

```
src/
  db/schema.ts          সব টেবিল (Drizzle)
  db/seed.ts            প্রাথমিক ডেটা
  lib/resources.ts      মাস্টার-ডেটা রিসোর্সের সংজ্ঞা (ফিল্ড, লেবেল, সার্চ কলাম)
  lib/permissions.ts    ফাংশন কোড ও মেনু
  lib/auth.ts           সেশন, বর্তমান ইউজার, requirePerm()
  lib/i18n.ts           বাংলা/ইংরেজি শব্দভান্ডার
  middleware.ts         লগইন ছাড়া ঢোকা বন্ধ
  app/(app)/m/[resource]/   সাধারণ লিস্ট/যোগ/এডিট পেইজ (সব মাস্টার ডেটা)
  app/(app)/config/users/   ইউজার
  app/(app)/config/roles/   রোল ও ফাংশন
```

### নতুন একটা সহজ মাস্টার টেবিল যোগ করতে

1. `src/db/schema.ts`-এ টেবিল লিখুন (`id`, `name` কলাম অবশ্যই রাখবেন)
2. `src/lib/resources.ts`-এ একটা এন্ট্রি দিন
3. `npm run db:push`, তারপর `npm run db:seed` (নতুন ফাংশন কোড DB-তে বসাতে)

মেনু, পারমিশন আর পেইজ নিজে থেকেই তৈরি হয়ে যাবে।

## নিরাপত্তা

- প্রতিটা পেইজ **ও** প্রতিটা server action-এর শুরুতে `requirePerm()` দিয়ে পারমিশন চেক হয়।
- Server Actions-এ Next.js নিজেই Origin যাচাই করে (CSRF সুরক্ষা)।
- React সব টেক্সট escape করে, তাই কাস্টমারের নামে HTML থাকলেও XSS হবে না।
- এরর বার্তা URL দিয়ে কোড আকারে আসে (`?err=duplicate`), মুক্ত টেক্সট আসে না।
- সুপার-অ্যাডমিন শুধু আরেক সুপার-অ্যাডমিন বানাতে বা বদলাতে পারে। নিজেকে নিষ্ক্রিয় করা যায় না।
- `users.manage` পারমিশন শুধু বিশ্বস্ত অ্যাডমিনকে দিন। এটা থাকলে যে কেউ নিজেকে যেকোনো রোল দিতে পারে।

## পুরনো ডেটা আনা (পরের কাজ)

প্রতিটা মূল টেবিলে `legacy_id` কলাম আছে। পুরনো MySQL থেকে CSV/SQL dump নিয়ে ইমপোর্ট করার সময়
পুরনো আইডি `legacy_id`-তে রাখা হবে। তারপর সেটা দিয়ে আইটেম → ক্যাটাগরি/লেখক/প্রকাশনীর সম্পর্ক মেলানো হবে।
পুরনো পাসওয়ার্ড hash সম্ভবত আলাদা ফরম্যাটের, তাই ইউজারদের নতুন পাসওয়ার্ড দিতে হবে।

## পরের ধাপগুলো

- **ধাপ ২**: Purchase, Sale, রিটার্ন, Sale Modify, ইনভেন্টরি (`stock_movements` লেজার), ওয়্যারহাউস ট্রান্সফার, রিকুইজিশন, স্টক কাউন্ট
- **ধাপ ৩**: চার্ট অফ অ্যাকাউন্টস, ডাবল-এন্ট্রি জার্নাল, পেমেন্ট/রিসিভ/খরচ, লেজার, P&L, ব্যালান্স শিট, ক্যাশ ফ্লো, ড্যাশবোর্ড
- **ধাপ ৪**: HR (ZKTeco অ্যাটেনডেন্স, শিফট, ছুটি, পে-রোল), Manufacturing (BOM, প্রোডাকশন অর্ডার)

প্রোডাকশনে ডেটা জমা শুরু হওয়ার পর `db:push`-এর বদলে `db:generate` + `db:migrate` ব্যবহার করুন,
যাতে প্রতিটা স্কিমা পরিবর্তনের মাইগ্রেশন ফাইল রিপোতে থেকে যায়।
