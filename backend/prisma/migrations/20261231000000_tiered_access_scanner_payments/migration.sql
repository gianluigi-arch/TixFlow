-- Additive migration for SUPER_ADMIN role, event manager assignment, user suspension,
-- temporary gate scanner access codes/sessions, and check-in actor auditing.
-- Safe on live databases with existing concerts and orders (zero data loss).

ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Revoke existing JWTs whenever role, password, or active status changes (even outside the API).
CREATE OR REPLACE FUNCTION invalidate_user_sessions() RETURNS trigger AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.password_hash IS DISTINCT FROM OLD.password_hash
     OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    NEW.session_version := OLD.session_version + 1;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS managed_by UUID REFERENCES users(id) ON DELETE SET NULL;

UPDATE events
SET managed_by = created_by
WHERE managed_by IS NULL;

CREATE INDEX IF NOT EXISTS events_managed_by_idx ON events (managed_by);

CREATE TABLE IF NOT EXISTS scanner_access_codes (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    UUID         NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_by  UUID         NOT NULL REFERENCES users(id),
  code_hash   VARCHAR(64)  NOT NULL UNIQUE,
  code_hint   VARCHAR(24)  NOT NULL,
  label       VARCHAR(100),
  starts_at   TIMESTAMPTZ  NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL,
  max_devices INTEGER      NOT NULL DEFAULT 20,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT scanner_access_codes_max_devices_check CHECK (max_devices >= 1 AND max_devices <= 200),
  CONSTRAINT scanner_access_codes_window_check CHECK (expires_at > starts_at)
);

CREATE INDEX IF NOT EXISTS scanner_access_codes_event_active_idx
  ON scanner_access_codes (event_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS scanner_sessions (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  access_code_id UUID        NOT NULL REFERENCES scanner_access_codes(id) ON DELETE CASCADE,
  event_id       UUID        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  staff_name     VARCHAR(80) NOT NULL,
  token_hash     VARCHAR(64) NOT NULL UNIQUE,
  revoked_at     TIMESTAMPTZ,
  last_used_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS scanner_sessions_code_active_idx
  ON scanner_sessions (access_code_id, revoked_at);

CREATE INDEX IF NOT EXISTS scanner_sessions_event_active_idx
  ON scanner_sessions (event_id, revoked_at);

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS checked_in_by_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS scanner_session_id UUID REFERENCES scanner_sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS tickets_scanner_session_id_idx
  ON tickets (scanner_session_id);
