-- =============================================================================
-- THE EVERGREEN EXPRESS — A SECRET CHRISTMAS JOURNEY
-- DATABASE MIGRATION: 004_faculty_spc_integration.sql
-- Integrates official SPC ID column for pre-imported college faculty records
-- =============================================================================

-- 1. Add spc_id column to participants if not exists
ALTER TABLE participants
ADD COLUMN IF NOT EXISTS spc_id VARCHAR(64);

-- 2. Backfill existing participants safely so no existing records break
UPDATE participants
SET spc_id = participant_id
WHERE spc_id IS NULL;

-- 3. Enforce case-insensitive uniqueness on spc_id and email
CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_spc_id_upper
ON participants (UPPER(spc_id));

CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_email_lower
ON participants (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_participants_full_name_lower
ON participants (LOWER(TRIM(full_name)));
