/**
 * বাংলাদেশের ৮ বিভাগ ও ৬৪ জেলা। ঠিকানার শেষে "…, X জেলা, Y বিভাগ" হিসেবে বসে,
 * তাই চালান, কুরিয়ার, হোয়াটসঅ্যাপ সব জায়গায় আপনা থেকেই পুরো ঠিকানা যায়। (ব্রাউজার ও সার্ভার দুই জায়গায় চলে)
 */
type Div = { bn: string; en: string; alt?: string; d: [bn: string, en: string, alt?: string][] };

export const DIVISIONS: Div[] = [
  { bn: "ঢাকা", en: "Dhaka", d: [["ঢাকা", "Dhaka"], ["ফরিদপুর", "Faridpur"], ["গাজীপুর", "Gazipur"], ["গোপালগঞ্জ", "Gopalganj"], ["কিশোরগঞ্জ", "Kishoreganj"], ["মাদারীপুর", "Madaripur"], ["মানিকগঞ্জ", "Manikganj"], ["মুন্সীগঞ্জ", "Munshiganj"], ["নারায়ণগঞ্জ", "Narayanganj"], ["নরসিংদী", "Narsingdi"], ["রাজবাড়ী", "Rajbari"], ["শরীয়তপুর", "Shariatpur"], ["টাঙ্গাইল", "Tangail"]] },
  { bn: "চট্টগ্রাম", en: "Chattogram", alt: "Chittagong", d: [["বান্দরবান", "Bandarban"], ["ব্রাহ্মণবাড়িয়া", "Brahmanbaria"], ["চাঁদপুর", "Chandpur"], ["চট্টগ্রাম", "Chattogram", "Chittagong"], ["কুমিল্লা", "Cumilla", "Comilla"], ["কক্সবাজার", "Cox's Bazar", "Coxs Bazar"], ["ফেনী", "Feni"], ["খাগড়াছড়ি", "Khagrachhari", "Khagrachari"], ["লক্ষ্মীপুর", "Lakshmipur", "Laxmipur"], ["নোয়াখালী", "Noakhali"], ["রাঙ্গামাটি", "Rangamati"]] },
  { bn: "রাজশাহী", en: "Rajshahi", d: [["বগুড়া", "Bogura", "Bogra"], ["জয়পুরহাট", "Joypurhat"], ["নওগাঁ", "Naogaon"], ["নাটোর", "Natore"], ["চাঁপাইনবাবগঞ্জ", "Chapainawabganj", "Nawabganj"], ["পাবনা", "Pabna"], ["রাজশাহী", "Rajshahi"], ["সিরাজগঞ্জ", "Sirajganj"]] },
  { bn: "খুলনা", en: "Khulna", d: [["বাগেরহাট", "Bagerhat"], ["চুয়াডাঙ্গা", "Chuadanga"], ["যশোর", "Jashore", "Jessore"], ["ঝিনাইদহ", "Jhenaidah"], ["খুলনা", "Khulna"], ["কুষ্টিয়া", "Kushtia"], ["মাগুরা", "Magura"], ["মেহেরপুর", "Meherpur"], ["নড়াইল", "Narail"], ["সাতক্ষীরা", "Satkhira"]] },
  { bn: "বরিশাল", en: "Barishal", alt: "Barisal", d: [["বরগুনা", "Barguna"], ["বরিশাল", "Barishal", "Barisal"], ["ভোলা", "Bhola"], ["ঝালকাঠি", "Jhalokati", "Jhalakathi"], ["পটুয়াখালী", "Patuakhali"], ["পিরোজপুর", "Pirojpur"]] },
  { bn: "সিলেট", en: "Sylhet", d: [["হবিগঞ্জ", "Habiganj"], ["মৌলভীবাজার", "Moulvibazar", "Maulvibazar"], ["সুনামগঞ্জ", "Sunamganj"], ["সিলেট", "Sylhet"]] },
  { bn: "রংপুর", en: "Rangpur", d: [["দিনাজপুর", "Dinajpur"], ["গাইবান্ধা", "Gaibandha"], ["কুড়িগ্রাম", "Kurigram"], ["লালমনিরহাট", "Lalmonirhat"], ["নীলফামারী", "Nilphamari"], ["পঞ্চগড়", "Panchagarh"], ["রংপুর", "Rangpur"], ["ঠাকুরগাঁও", "Thakurgaon"]] },
  { bn: "ময়মনসিংহ", en: "Mymensingh", d: [["জামালপুর", "Jamalpur"], ["ময়মনসিংহ", "Mymensingh"], ["নেত্রকোণা", "Netrokona", "Netrakona"], ["শেরপুর", "Sherpur"]] },
];

export type Area = { street: string; division: string; district: string };
export const divisionOf = (district: string) => DIVISIONS.find((v) => v.d.some((x) => x[0] === district))?.bn ?? "";

/** শেষে "X জেলা" / "Y বিভাগ" থাকলে আলাদা করে (আগে শব্দের শুরু হতে হবে) */
function cut(s: string, word: string): string | null {
  if (!s.endsWith(word)) return null;
  const rest = s.slice(0, -word.length);
  if (rest && !/[\s,،]$/.test(rest)) return null;
  return rest.endsWith(", ") ? rest.slice(0, -2) : rest.replace(/[\s,]+$/, (m) => (m === " " || m === "," ? "" : m.replace(/^,?\s?/, "")));
}

export function splitAddress(a: string | null | undefined): Area {
  let s = a ?? "", division = "", district = "";
  for (const v of DIVISIONS) {
    const r = cut(s, `${v.bn} বিভাগ`);
    if (r !== null) { s = r; division = v.bn; break; }
  }
  const pool = division ? DIVISIONS.filter((v) => v.bn === division) : DIVISIONS;
  outer: for (const v of pool)
    for (const [d] of v.d) {
      const r = cut(s, `${d} জেলা`);
      if (r !== null) { s = r; district = d; division ||= v.bn; break outer; }
    }
  return { street: s, division, district };
}

export function joinAddress({ street, division, district }: Area): string {
  const tail = [district && `${district} জেলা`, division && `${division} বিভাগ`].filter(Boolean).join(", ");
  if (!tail) return street;
  return street.trim() ? `${street}, ${tail}` : tail;
}
