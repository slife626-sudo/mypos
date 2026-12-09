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
        // items/… = বইয়ের ফাইল · people/… = লেখকের ছবি / প্রকাশনীর লোগো
        const forItems = /^items\/[\w.\-]+$/.test(pathname);
        const forPeople = /^people\/[\w.\-]+$/.test(pathname);
        if (!forItems && !forPeople) throw new Error("Bad path");
        const ok = forItems ? user?.perms.has("items.edit") : user && (user.perms.has("authors.edit") || user.perms.has("publications.edit"));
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
