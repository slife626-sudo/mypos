-- বইয়ের গ্যালারি (সর্বোচ্চ ৫টি ছবি) ও একটা YouTube ভিডিও। বারবার চালালেও সমস্যা নেই।
ALTER TABLE items ADD COLUMN IF NOT EXISTS gallery jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE items ADD COLUMN IF NOT EXISTS video_url varchar(300);
