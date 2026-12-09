CREATE TABLE IF NOT EXISTS entertainment_libraries (
  owner_email TEXT PRIMARY KEY NOT NULL,
  library_json TEXT NOT NULL CHECK (length(library_json) BETWEEN 1 AND 160000),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1)
);
