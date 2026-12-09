import { publicOptions } from "@/lib/public-api";
import { peopleGET } from "@/lib/public-people";

export const dynamic = "force-dynamic";
export const OPTIONS = publicOptions;

/** প্রকাশনী: GET /api/public/publishers · ?slug=… পাতা (পরিচিতি, বিষয়, বই) */
export async function GET(req: Request) {
  return peopleGET("publishers", req);
}
