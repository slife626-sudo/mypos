import { publicOptions } from "@/lib/public-api";
import { peopleGET } from "@/lib/public-people";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/** লেখক: GET /api/public/authors · ?slug=… পাতা (পরিচিতি, বিষয়, বই) */
export async function GET(req: Request) {
  return peopleGET("authors", req);
}
