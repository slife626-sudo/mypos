-- একাধিক মাধ্যমে টাকা: একই বিল বা ভাউচারে যেমন নগদ ১০ + বিকাশ ৫।
-- আগের সব বিল ও ভাউচার আগের মতোই থাকে (pay_split খালি = আগের নিয়ম)।
-- দুবার চালালেও ক্ষতি নেই।
BEGIN;

ALTER TABLE sales     ADD COLUMN IF NOT EXISTS pay_split jsonb;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS pay_split jsonb;
ALTER TABLE vouchers  ADD COLUMN IF NOT EXISTS pay_split jsonb;

-- টাকার দিক: ভাগ না থাকলে একটা লাইন (আগের মতো), থাকলে প্রতিটা মাধ্যমের জন্য একটা।
-- ভাগের যোগফল মোটের সমান না হলে পুরো সেভ বাতিল, যাতে ভুল হিসাব কখনো না ঢোকে।
CREATE OR REPLACE FUNCTION je_pay(p_entry integer, p_acct integer, p_split jsonb, p_amt numeric, p_sign integer)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE r record; v_sum numeric := 0;
BEGIN
  IF p_split IS NULL OR jsonb_typeof(p_split) <> 'array' OR jsonb_array_length(p_split) < 2 THEN
    PERFORM je_line(p_entry, p_acct, p_sign * p_amt, NULL, NULL);
    RETURN;
  END IF;
  FOR r IN SELECT x.m, x.a FROM jsonb_to_recordset(p_split) AS x(m text, a numeric) LOOP
    IF r.a IS NULL OR r.a <= 0 OR pay_acct(r.m) IS NULL THEN RAISE EXCEPTION 'pay_split: ভুল মাধ্যম বা টাকা (%)', r.m; END IF;
    PERFORM je_line(p_entry, pay_acct(r.m), p_sign * r.a, NULL, NULL);
    v_sum := v_sum + r.a;
  END LOOP;
  IF round(v_sum, 2) <> round(coalesce(p_amt, 0), 2) THEN RAISE EXCEPTION 'pay_split: ভাগের যোগফল % কিন্তু মোট %', v_sum, p_amt; END IF;
END $f$;

-- চলতি posting function-গুলোর শুধু টাকার লাইনটা বদলানো হয়, বাকিটা যেমন আছে তেমন থাকে।
-- যে লাইন খোঁজা হচ্ছে সেটা না পেলে কিছুই বদলায় না, ভুল দেখিয়ে থেমে যায়।
DO $do$
DECLARE f text; src text; rep text[]; i int; n int;
BEGIN
  FOR f, rep IN VALUES
    ('post_sale', ARRAY['PERFORM je_line(e, pay_acct(s.payment_method), s.paid, NULL, NULL);',
                        'PERFORM je_pay(e, pay_acct(s.payment_method), s.pay_split, s.paid, 1);']),
    ('post_purchase', ARRAY['PERFORM je_line(e, pay_acct(p.payment_method), -p.paid, NULL, NULL);',
                            'PERFORM je_pay(e, pay_acct(p.payment_method), p.pay_split, p.paid, -1);']),
    ('post_voucher', ARRAY['PERFORM je_line(e, v.account_id, v.amount, NULL, NULL);',
                           'PERFORM je_pay(e, v.account_id, v.pay_split, v.amount, 1);',
                           'PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);',
                           'PERFORM je_pay(e, v.account_id, v.pay_split, v.amount, -1);'])
  LOOP
    src := pg_get_functiondef(f::regproc);
    FOR i IN 1 .. array_length(rep, 1) BY 2 LOOP
      n := (length(src) - length(replace(src, rep[i], ''))) / length(rep[i]);
      IF n = 0 AND position(rep[i + 1] IN src) = 0 THEN
        RAISE EXCEPTION '% function-এ "%" পাওয়া যায়নি। কিছুই বদলানো হয়নি।', f, rep[i];
      END IF;
      src := replace(src, rep[i], rep[i + 1]);
    END LOOP;
    EXECUTE src;
  END LOOP;
END $do$;

COMMIT;

SELECT (SELECT count(*) FROM information_schema.columns WHERE column_name = 'pay_split' AND table_name IN ('sales', 'purchases', 'vouchers')) AS cols_3,
       (SELECT count(*) FROM pg_proc WHERE proname IN ('post_sale', 'post_purchase', 'post_voucher') AND prosrc LIKE '%je_pay%') AS fns_3;
