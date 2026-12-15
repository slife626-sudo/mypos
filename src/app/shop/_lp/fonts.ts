import { Anek_Bangla, Baloo_Da_2, Galada, Hind_Siliguri, Noto_Naskh_Arabic, Noto_Sans_Bengali, Noto_Serif_Bengali, Tiro_Bangla } from "next/font/google";

/** ল্যান্ডিং পেইজের ফন্ট — আগে থেকে লোড হয় না (preload: false), যে ফন্ট পেইজে লাগে শুধু সেটাই নামে */
const serif = Noto_Serif_Bengali({ subsets: ["bengali", "latin"], weight: ["400", "600", "700"], variable: "--lf-serif", display: "swap", preload: false });
const sans = Noto_Sans_Bengali({ subsets: ["bengali", "latin"], weight: ["400", "600", "700"], variable: "--lf-sans", display: "swap", preload: false });
const hind = Hind_Siliguri({ subsets: ["bengali", "latin"], weight: ["400", "600", "700"], variable: "--lf-hind", display: "swap", preload: false });
const anek = Anek_Bangla({ subsets: ["bengali", "latin"], weight: ["400", "600", "700"], variable: "--lf-anek", display: "swap", preload: false });
const baloo = Baloo_Da_2({ subsets: ["bengali", "latin"], weight: ["400", "600", "700"], variable: "--lf-baloo", display: "swap", preload: false });
const tiro = Tiro_Bangla({ subsets: ["bengali", "latin"], weight: "400", variable: "--lf-tiro", display: "swap", preload: false });
const galada = Galada({ subsets: ["bengali", "latin"], weight: "400", variable: "--lf-galada", display: "swap", preload: false });
const naskh = Noto_Naskh_Arabic({ subsets: ["arabic"], weight: ["400", "700"], variable: "--lf-ar", display: "swap", preload: false });

export const lpFonts = [serif, sans, hind, anek, baloo, tiro, galada, naskh].map((f) => f.variable).join(" ");
