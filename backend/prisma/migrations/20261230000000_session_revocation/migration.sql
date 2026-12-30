ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
-- Revoke sessions even when administrators update roles/passwords outside the API.
CREATE FUNCTION invalidate_user_sessions() RETURNS trigger AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN
    NEW.session_version := OLD.session_version + 1;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER users_invalidate_sessions BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION invalidate_user_sessions();
