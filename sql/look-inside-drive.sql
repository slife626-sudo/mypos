-- Look inside: Google Drive লিংক (আপলোড করা PDF-এর পাশাপাশি)। বারবার চালালেও সমস্যা নেই।
ALTER TABLE items ADD COLUMN IF NOT EXISTS sample_drive_url varchar(1000);
