CREATE TABLE IF NOT EXISTS vietnam_music_programs (
  owner_email TEXT PRIMARY KEY NOT NULL,
  program_json TEXT NOT NULL CHECK (length(program_json) BETWEEN 1 AND 100000),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
