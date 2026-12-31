-- Preferences and published exercise references only. Never store responses or billing state here.
CREATE TABLE practice_plans (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  portrait INTEGER CHECK (portrait IS NULL OR (typeof(portrait)='integer' AND portrait BETWEEN 0 AND 31)),
  weekly_goal INTEGER CHECK (weekly_goal IS NULL OR (typeof(weekly_goal)='integer' AND weekly_goal BETWEEN 1 AND 35)),
  saved TEXT NOT NULL CHECK (json_type(saved) = 'array' AND json_array_length(saved) <= 100),
  queue TEXT NOT NULL CHECK (json_type(queue) = 'array' AND json_array_length(queue) <= 24)
);
