/** ইউজারকে কোনো ওয়্যারহাউস অ্যাসাইন করা না থাকলে */
export function NoWarehouse({ lang }: { lang: "bn" | "en" }) {
  return (
    <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
      {lang === "bn"
        ? "আপনাকে কোনো ওয়্যারহাউস অ্যাসাইন করা নেই। অ্যাডমিন কনফিগ → ইউজার থেকে ওয়্যারহাউস দিলে এখানে কাজ করতে পারবেন।"
        : "You are not assigned to any warehouse. Ask an admin to assign one under Config → Users."}
    </p>
  );
}
