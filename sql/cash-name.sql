-- নগদ খাতের বাংলা নাম: "হাতে নগদ" → "নগদ ক্যাশ" (বারবার চালালেও সমস্যা নেই)
UPDATE accounts SET name_bn = 'নগদ ক্যাশ', updated_at = now() WHERE sys_key = 'cash';
SELECT code, name, name_bn FROM accounts WHERE sys_key = 'cash';
