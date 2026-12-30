ALTER TABLE "tickets"
  ADD COLUMN IF NOT EXISTS "seat_number" VARCHAR(32);

CREATE UNIQUE INDEX IF NOT EXISTS "tickets_tier_seat_active_unique"
  ON "tickets" ("tier_id", "seat_number")
  WHERE "seat_number" IS NOT NULL AND "status" <> 'CANCELLED';
