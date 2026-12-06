-- Per-discussion notification choice. No row: notified of replies if you started it or have
-- written in it. subscribed = true: notified anyway (following); false: never (muted).
CREATE TABLE IF NOT EXISTS discussion_thread_subscriptions (
    user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    thread_id   UUID        NOT NULL REFERENCES discussion_threads(id) ON DELETE CASCADE,
    subscribed  BOOLEAN     NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_discussion_thread_subscriptions_user ON discussion_thread_subscriptions (user_id);
