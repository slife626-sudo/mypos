/** কোড আপলোড হয়েছে কিন্তু প্রোডাকশনের কোনো SQL ফাইল এখনো চালানো হয়নি */
export function NotReady() {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
      <h1 className="text-lg font-bold">প্রোডাকশন চালু করতে আর একটা কাজ বাকি</h1>
      <p className="mt-1 text-sm">Neon-এর SQL Editor-এ প্রথমে production.sql (আগে চালানো থাকলে লাগবে না), তারপর production-2.sql, তারপর production-3.sql, একটার পর একটা পেস্ট করে Run দিন। তারপর এই পাতা রিফ্রেশ করুন।</p>
    </div>
  );
}
