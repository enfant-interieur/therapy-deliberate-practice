-- Bounded private counters only. No responses, task IDs, score data or billing state.
-- Account deletion cascades. Repeated activity updates the same row.
CREATE TABLE practice_activity (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity TEXT NOT NULL CHECK (length(activity) BETWEEN 1 AND 24),
  day INTEGER NOT NULL CHECK (typeof(day) = 'integer' AND day >= 0),
  daily_count INTEGER NOT NULL CHECK (typeof(daily_count) = 'integer' AND daily_count BETWEEN 1 AND 12),
  total_count INTEGER NOT NULL CHECK (typeof(total_count) = 'integer' AND total_count >= daily_count),
  PRIMARY KEY (user_id, activity)
);
