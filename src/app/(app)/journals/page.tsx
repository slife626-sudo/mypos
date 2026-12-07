import { redirect } from "next/navigation";

// জার্নালের আলাদা তালিকা আর নেই — হিসাব → লেনদেন পেইজে "জার্নাল" ফিল্টার
export default function Journals() {
  redirect("/transactions?type=journal");
}
