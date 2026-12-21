"use client";

import { useState } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteFair } from "../actions";
import { FairForm } from "../OpenFairForm";

type F = { id: number; name: string; place: string; start: string; end: string; tier: string; manager: string; note: string };

/** অ্যাডমিন: চলমান মেলা এডিট বা মুছে ফেলা */
export function FairAdmin({ fair, today, sent }: { fair: F; today: string; sent: number }) {
  const [edit, setEdit] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setEdit(!edit)} className="btn-outline">
          ✏️ মেলার তথ্য এডিট
        </button>
        <form action={deleteFair}>
          <input type="hidden" name="fairId" value={fair.id} />
          <ConfirmButton
            message={
              sent > 0
                ? `"${fair.name}" মুছে ফেলবেন? মেলায় যত বই আছে সব প্রধান গুদামে ফেরত যাবে। মেলার খরচগুলো থাকবে, শুধু মেলার সাথে জোড়া খুলে যাবে। গোনা থাকলে মুছে যাবে।`
                : `"${fair.name}" মুছে ফেলবেন?`
            }
          >
            🗑 মেলা মুছুন
          </ConfirmButton>
        </form>
        <span className="text-sm text-gray-500">শুধু অ্যাডমিন দেখতে পান</span>
      </div>
      {edit && <FairForm today={today} edit={fair} onDone={() => setEdit(false)} />}
    </div>
  );
}
