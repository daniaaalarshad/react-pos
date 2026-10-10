CREATE TABLE counter_pos.password_resets (
 user_id uuid PRIMARY KEY REFERENCES counter_pos.users(id) ON DELETE CASCADE,
 token_hash text UNIQUE NOT NULL,
 expires_at timestamptz NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT now()
);
