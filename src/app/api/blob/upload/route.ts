import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getCurrentUser } from "@/lib/auth";

/**
 * ব্রাউজার থেকে সরাসরি Vercel Blob-এ ফাইল আপলোড (ছবি, Look inside PDF, ই-বুক)।
 * Vercel → Storage → Blob স্টোর এই প্রজেক্টে যুক্ত করলে BLOB_READ_WRITE_TOKEN নিজে থেকেই বসে।
 */
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const user = await getCurrentUser();
        // items/… = বইয়ের ফাইল · people/… = লেখকের ছবি / প্রকাশনীর লোগো · categories/… ও banners/… = ক্যাটাগরির ছবি / ওয়েবসাইটের ব্যানার
        const kind = (/^(items|people|categories|banners|logos|bills|chats)\/[\w.\-]+$/.exec(pathname) ?? [])[1];
        if (!kind) throw new Error("Bad path");
        // নতুন যোগ বা এডিট — যেকোনোটার অনুমতি থাকলেই ছবি/ফাইল তোলা যায়
        const can = (r: string) => Boolean(user && (user.perms.has(`${r}.create`) || user.perms.has(`${r}.edit`)));
        // bills/… = ক্রয় বা খরচের বিল/রশিদের ছবি
        if (kind === "bills") {
          if (!(can("purchases") || can("vouchers"))) throw new Error("Not allowed");
          return { allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"], maximumSizeInBytes: 10 * 1024 * 1024, addRandomSuffix: true };
        }
        // chats/… = চ্যাটে কাস্টমারকে পাঠানো ছবি বা PDF
        if (kind === "chats") {
          if (!user?.perms.has("chat.use")) throw new Error("Not allowed");
          return { allowedContentTypes: ["image/jpeg", "image/png", "application/pdf"], maximumSizeInBytes: 20 * 1024 * 1024, addRandomSuffix: true };
        }
        const ok =
          kind === "items" ? can("items") : kind === "people" ? can("authors") || can("publications") : kind === "logos" ? can("companies") : can("item-categories");
        if (!ok) throw new Error("Not allowed");
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf", "application/epub+zip"],
          maximumSizeInBytes: 200 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        /* URL ফর্মের সাথে সেভ হয় — এখানে কিছু করার নেই */
      },
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
