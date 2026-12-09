-- পাবলিক ওয়েবসাইট (দোকান): সাইটের সেটিং আর আলাদা লেখার পাতা
-- web-home.sql-এর পরে চালাবেন। বারবার চালালেও সমস্যা নেই (আগের সেটিং মুছবে না)।
CREATE TABLE IF NOT EXISTS site_settings (
  key        varchar(60) PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO site_settings (key, value) VALUES ('site', '{
  "name": "ওয়াহীদিয়া ইসলামিয়া লাইব্রেরী",
  "shortName": "ওয়াহীদিয়া",
  "tagline": "নির্ভরযোগ্য ইসলামী বইয়ের একমাত্র ঠিকানা",
  "hotline": "01978 841 840",
  "whatsapp": "8801978841840",
  "email": "",
  "address": "",
  "logoUrl": "",
  "facebook": "https://www.facebook.com/wahidiyaislamialibrary",
  "youtube": "https://www.youtube.com/@WahidiyaIslamiaLibrary",
  "footerAbout": "",
  "primaryColor": "#134621",
  "accentColor": "#F26A30",
  "freeShipNote": "",
  "footerLinks": [
    {"label": "গোপনীয়তা নীতি", "url": "/page/privacy-policy"},
    {"label": "সেবার শর্তাবলী", "url": "/page/terms"},
    {"label": "যোগাযোগ", "url": "/page/contact"}
  ]
}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO site_settings (key, value) VALUES ('pages', '[
  {"slug": "privacy-policy", "title": "গোপনীয়তা নীতি", "body": "এখানে আপনার গোপনীয়তা নীতি লিখুন — ERP › ক্যাটাগরি › ⚙ সাইট সেটিং থেকে।"},
  {"slug": "terms", "title": "সেবার শর্তাবলী", "body": "এখানে অর্ডার, ডেলিভারি, ফেরত ও মূল্য পরিশোধের শর্তগুলো লিখুন।"},
  {"slug": "contact", "title": "যোগাযোগ", "body": "হটলাইন: 01978 841 840\nWhatsApp: 01978 841 840"}
]'::jsonb)
ON CONFLICT (key) DO NOTHING;

SELECT key, updated_at FROM site_settings ORDER BY key;
