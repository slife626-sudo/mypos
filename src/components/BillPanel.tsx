"use client";

import { addBillFiles, removeBillFile } from "@/app/(app)/attach-actions";
import type { Attach, RefType } from "@/lib/attachments";
import { BillPhotos } from "./BillPhotos";

/** ক্রয় / ভাউচারের দেখার পাতায় বিলের ছবি: সাথে সাথে যোগ বা মোছা */
export function BillPanel({ refType, id, initial, canEdit }: { refType: RefType; id: number; initial: Attach[]; canEdit: boolean }) {
  if (!canEdit && !initial.length) return null;
  return (
    <section id="bills" className="no-print card scroll-mt-4" aria-label="বিলের ছবি">
      <BillPhotos
        initial={initial}
        canEdit={canEdit}
        onAdd={(f) => addBillFiles(refType, id, f)}
        onRemove={(f) => (f.id ? removeBillFile(refType, id, f.id) : Promise.resolve({}))}
      />
    </section>
  );
}
