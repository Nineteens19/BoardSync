-- BoardSync Unit 6: Google / Gmail OAuth 2.0 / OIDC Identities & Passwordless Account Support
-- Additive, idempotent migration (RESILIENCY-04, SECURITY-11, SECURITY-12)

-- 1. Allow nullable password_hash for accounts provisioned via Google Invite or Org Domain Auto-Join
ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL;

-- 2. External OAuth / OIDC Identities table (keyed by immutable provider + sub)
CREATE TABLE IF NOT EXISTS user_oauth_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(32) NOT NULL CHECK (provider IN ('GOOGLE')),
  provider_subject VARCHAR(255) NOT NULL,
  provider_email VARCHAR(255) NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_oauth_provider_subject
  ON user_oauth_identities (provider, provider_subject);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_oauth_user_provider
  ON user_oauth_identities (user_id, provider);

CREATE INDEX IF NOT EXISTS idx_user_oauth_user_id
  ON user_oauth_identities (user_id);

-- 3. Grant least-privilege runtime access to boardsync_app
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boardsync_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE user_oauth_identities TO boardsync_app;
  END IF;
END $$;
