-- একাধিক লেখক / অনুবাদক / সম্পাদক / প্রকাশনী। প্রথমজন আগের মতো items-এর ঘরে, বাকিরা এখানে।
CREATE TABLE IF NOT EXISTS item_people (
  item_id    integer NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  role       varchar(12) NOT NULL,          -- author | translator | editor | publisher
  person_id  integer NOT NULL,              -- authors.id (publisher হলে publications.id)
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, role, person_id)
);
CREATE INDEX IF NOT EXISTS item_people_person_idx ON item_people (role, person_id);
