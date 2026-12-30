CREATE EXTENSION IF NOT EXISTS dblink;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT FROM pg_database WHERE datname = 'good_lang'
        ) THEN
            PERFORM dblink_exec('dbname=postgres', 'CREATE DATABASE good_lang');
        END IF;
    END
$$;

CREATE SCHEMA IF NOT EXISTS public AUTHORIZATION postgres;

CREATE TABLE IF NOT EXISTS migrations_history (
    id VARCHAR PRIMARY KEY UNIQUE,
    applied_on TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
);

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Migration: activation_links
-- Description: Creates the activation_links table linked to accounts

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'add_accounts'
        ) THEN
            CREATE TABLE IF NOT EXISTS accounts (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                email VARCHAR(255) UNIQUE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
            );

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_accounts', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;

-- Migration: activation_links
-- Description: Creates the activation_links table linked to accounts

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'activation_links'
        ) THEN
            CREATE TABLE IF NOT EXISTS activation_links (
                account_id UUID NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
                email VARCHAR(255) UNIQUE,
                code VARCHAR(255) NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
            );

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('activation_links', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;

-- Migration: rename_activation_links_to_sign_in_links
-- Description: Renames activation_links table to sign_in_links and makes email NOT NULL

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'rename_activation_links_to_sign_in_links'
        ) THEN
            ALTER TABLE activation_links RENAME TO sign_in_links;
            ALTER TABLE sign_in_links ALTER COLUMN email SET NOT NULL;

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('rename_activation_links_to_sign_in_links', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;

-- Migration: add_account_log
-- Description: Creates the account_log table

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'add_account_log'
        ) THEN
            CREATE TABLE IF NOT EXISTS account_log (
                   account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                   action_type INTEGER NOT NULL,
                   created_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
            );

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_account_log', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;

-- Migration: add_status_to_accounts
-- Description: Adds a 'status' column to accounts to track free/paid state

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'add_status_to_accounts'
        ) THEN
            ALTER TABLE accounts
                ADD COLUMN IF NOT EXISTS status VARCHAR(50) NOT NULL DEFAULT 'free';

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_status_to_accounts', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;


-- Migration: add_stripe_customer_id_to_accounts
-- Description: Adds 'stripe_customer_id' to accounts to store the permanent Stripe customer identifier

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'add_stripe_customer_id_to_accounts'
        ) THEN

            ALTER TABLE accounts
                ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255);

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_stripe_customer_id_to_accounts', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;

-- Migration: add_sign_in_links
-- Description: Creates the sign_in_links table for email verification codes

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'add_sign_in_links'
        ) THEN
            DROP TABLE IF EXISTS sign_in_links;
            CREATE TABLE IF NOT EXISTS sign_in_links (
                 account_id UUID NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
                 email VARCHAR(255) NOT NULL UNIQUE,
                 code VARCHAR(255) NOT NULL,
                 created_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
                 expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + interval '10 minutes')
            );

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_sign_in_links', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;

-- Migration: make_account_id_nullable_in_sign_in_links
-- Description: Makes account_id nullable in sign_in_links

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'make_account_id_nullable_in_sign_in_links'
        ) THEN
            ALTER TABLE sign_in_links
                ALTER COLUMN account_id DROP NOT NULL;

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('make_account_id_nullable_in_sign_in_links', (NOW() AT TIME ZONE 'UTC'));
        END IF;
    END
$$;

COMMIT;

-- Migration: alter_accounts_created_at_no_tz
-- Description: Changes accounts.created_at from TIMESTAMPTZ to TIMESTAMP (no timezone) stored in UTC

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'alter_accounts_created_at_no_tz'
        ) THEN

            -- 1) Convert column type safely (keep the same moment in time)
            ALTER TABLE accounts
                ALTER COLUMN created_at
                    TYPE TIMESTAMP WITHOUT TIME ZONE
                    USING created_at AT TIME ZONE 'UTC';

            -- 2) Update default to UTC (but without timezone type)
            ALTER TABLE accounts
                ALTER COLUMN created_at
                    SET DEFAULT (NOW() AT TIME ZONE 'UTC');

            -- 3) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_accounts_created_at_no_tz', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: alter_sign_in_links_timestamps_no_tz
-- Description: Convert sign_in_links created_at and expires_at to TIMESTAMP WITHOUT TIME ZONE (UTC)

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'alter_sign_in_links_timestamps_no_tz'
        ) THEN

            -- 1) created_at → TIMESTAMP WITHOUT TIME ZONE (UTC)
            ALTER TABLE sign_in_links
                ALTER COLUMN created_at
                    TYPE TIMESTAMP WITHOUT TIME ZONE
                    USING created_at AT TIME ZONE 'UTC';

            ALTER TABLE sign_in_links
                ALTER COLUMN created_at
                    SET DEFAULT (NOW() AT TIME ZONE 'UTC');

            -- 2) expires_at → TIMESTAMP WITHOUT TIME ZONE (UTC)
            ALTER TABLE sign_in_links
                ALTER COLUMN expires_at
                    TYPE TIMESTAMP WITHOUT TIME ZONE
                    USING expires_at AT TIME ZONE 'UTC';

            ALTER TABLE sign_in_links
                ALTER COLUMN expires_at
                    SET DEFAULT ((NOW() AT TIME ZONE 'UTC') + INTERVAL '10 minutes');

            -- 3) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_sign_in_links_timestamps_no_tz', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;


-- Migration: fix_timestamp_defaults_use_now
-- Description: Fix defaults for TIMESTAMPTZ columns to use NOW() without AT TIME ZONE

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'fix_timestamp_defaults_use_now'
        ) THEN

            -- accounts.created_at
            ALTER TABLE accounts
                ALTER COLUMN created_at
                    SET DEFAULT NOW();

            -- sign_in_links timestamps
            ALTER TABLE sign_in_links
                ALTER COLUMN created_at
                    SET DEFAULT NOW(),
                ALTER COLUMN expires_at
                    SET DEFAULT (NOW() + INTERVAL '10 minutes');

            -- record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('fix_timestamp_defaults_use_now', NOW());

        END IF;
    END
$$;

COMMIT;


-- Migration: alter_sign_in_links_timestamps_tz
-- Description: Convert sign_in_links created_at and expires_at to TIMESTAMP WITHOUT TIME ZONE (UTC)

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'alter_sign_in_links_timestamps_tz'
        ) THEN

            -- 1) created_at → TIMESTAMP WITHOUT TIME ZONE (UTC)
            ALTER TABLE sign_in_links
                ALTER COLUMN created_at
                    TYPE TIMESTAMP WITH TIME ZONE
                    USING created_at AT TIME ZONE 'UTC';

            ALTER TABLE sign_in_links
                ALTER COLUMN created_at
                    SET DEFAULT (NOW() AT TIME ZONE 'UTC');

            -- 2) expires_at → TIMESTAMP WITHOUT TIME ZONE (UTC)
            ALTER TABLE sign_in_links
                ALTER COLUMN expires_at
                    TYPE TIMESTAMP WITH TIME ZONE
                    USING expires_at AT TIME ZONE 'UTC';

            ALTER TABLE sign_in_links
                ALTER COLUMN expires_at
                    SET DEFAULT ((NOW() AT TIME ZONE 'UTC') + INTERVAL '10 minutes');

            -- 3) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_sign_in_links_timestamps_tz', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: alter_sign_in_links_unique_email
-- Description: Add UNIQUE index to email of sign_in_links table

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history WHERE id = 'alter_sign_in_links_unique_email'
        ) THEN

            -- 1) Add index
            CREATE UNIQUE INDEX IF NOT EXISTS sign_in_links_unique_email
                ON sign_in_links (email);

            -- 2) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_sign_in_links_unique_email', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: alter_accounts_add_translations_quota
-- Description: Add translations_quota column to accounts table

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1 FROM migrations_history
            WHERE id = 'alter_accounts_add_translations_quota'
        ) THEN

            -- 1) Add column
            ALTER TABLE accounts
                ADD COLUMN IF NOT EXISTS translations_quota INTEGER DEFAULT 10;

            -- 2) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_accounts_add_translations_quota', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: add_trial_fields_to_accounts
-- Description: Adds trial flags and start timestamp to accounts

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_trial_fields_to_accounts'
        ) THEN

            ALTER TABLE accounts
                ADD COLUMN IF NOT EXISTS is_trial BOOLEAN NOT NULL DEFAULT FALSE,
                ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_trial_fields_to_accounts', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: rename_trial_started_at_to_trial_ended_at
-- Description: Renames trial_started_at column to trial_ended_at in accounts

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'rename_trial_started_at_to_trial_ended_at'
        ) THEN

            -- Rename column only if old one exists and new one does not
            IF EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_name = 'accounts'
                  AND column_name = 'trial_started_at'
            ) AND NOT EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_name = 'accounts'
                  AND column_name = 'trial_ended_at'
            ) THEN
                ALTER TABLE accounts
                    RENAME COLUMN trial_started_at TO trial_ended_at;
            END IF;

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('rename_trial_started_at_to_trial_ended_at', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: alter_accounts_trial_ended_at_tz
-- Description: Convert accounts.trial_ended_at to TIMESTAMP WITH TIME ZONE (UTC)

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'alter_accounts_trial_ended_at_tz'
        ) THEN

            -- Convert column type (preserve moment in time)
            ALTER TABLE accounts
                ALTER COLUMN trial_ended_at
                    TYPE TIMESTAMP WITH TIME ZONE
                    USING trial_ended_at AT TIME ZONE 'UTC';

            -- Set default to UTC
            ALTER TABLE accounts
                ALTER COLUMN trial_ended_at
                    SET DEFAULT (NOW() AT TIME ZONE 'UTC');

            -- Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_accounts_trial_ended_at_tz', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: add_inquiries_table
-- Description: Creates inquiries table to store early interest emails

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_inquiries_table'
        ) THEN

            CREATE TABLE IF NOT EXISTS inquiries (
                                                     email VARCHAR(255) PRIMARY KEY,
                                                     created_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
            );

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_inquiries_table', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: add_promo_codes_table
-- Description: Creates promo_codes table linked to accounts

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_promo_codes_table'
        ) THEN

            CREATE TABLE IF NOT EXISTS promo_codes (
                                                       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                                                       account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                                                       promo_code VARCHAR(100) NOT NULL,
                                                       expiration_date TIMESTAMPTZ NOT NULL,
                                                       original_price NUMERIC NOT NULL,
                                                       discounted_price NUMERIC NOT NULL,
                                                       discount_percentage INTEGER NOT NULL,
                                                       created_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
                                                       UNIQUE (promo_code)
            );

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_promo_codes_table', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: add_daily_translation_limit_to_accounts
-- Description: Adds daily_translation_limit column to accounts table

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_daily_translation_limit_to_accounts'
        ) THEN

            -- 1) Add column with default
            ALTER TABLE accounts
                ADD COLUMN IF NOT EXISTS daily_translation_limit INTEGER NOT NULL DEFAULT 7;

            -- 2) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_daily_translation_limit_to_accounts', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: rename_daily_translation_limit_and_add_time_span
-- Description: Renames daily_translation_limit to translation_limit and adds limit_time_span_seconds

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'rename_daily_translation_limit_and_add_time_span'
        ) THEN

            -- 1) Rename column if old exists and new does not
            IF EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_name = 'accounts'
                  AND column_name = 'daily_translation_limit'
            ) AND NOT EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_name = 'accounts'
                  AND column_name = 'translation_limit'
            ) THEN
                ALTER TABLE accounts
                    RENAME COLUMN daily_translation_limit TO translation_limit;
            END IF;

            -- 2) Add translation_limit if neither exists (fresh DB safety)
            IF NOT EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_name = 'accounts'
                  AND column_name = 'translation_limit'
            ) THEN
                ALTER TABLE accounts
                    ADD COLUMN translation_limit INTEGER NOT NULL DEFAULT 7;
            END IF;

            -- 3) Add time span column
            ALTER TABLE accounts
                ADD COLUMN IF NOT EXISTS limit_time_span_seconds INTEGER NOT NULL DEFAULT (24 * 3600);

            -- 4) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('rename_daily_translation_limit_and_add_time_span', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: alter_accounts_set_default_translations_quota_8
-- Description: Set default value of translations_quota to 8

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'alter_accounts_set_default_translations_quota_8'
        ) THEN

            -- 1) Ensure column exists (defensive)
            IF EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_name = 'accounts'
                  AND column_name = 'translations_quota'
            ) THEN

                -- 2) Set DEFAULT to 8 for new rows
                ALTER TABLE accounts
                    ALTER COLUMN translations_quota SET DEFAULT 8;

                -- 3) Backfill NULLs (optional but safe)
                UPDATE accounts
                SET translations_quota = 8
                WHERE translations_quota IS NULL;

            END IF;

            -- 4) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_accounts_set_default_translations_quota_8', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

-- Migration: alter_accounts_set_default_translations_quota_7
-- Description: Set default value of translations_quota to 7

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'alter_accounts_set_default_translations_quota_7'
        ) THEN

            -- 1) Ensure column exists (defensive)
            IF EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_name = 'accounts'
                  AND column_name = 'translations_quota'
            ) THEN

                -- 2) Set DEFAULT to 8 for new rows
                ALTER TABLE accounts
                    ALTER COLUMN translations_quota SET DEFAULT 7;

                -- 3) Backfill NULLs (optional but safe)
                UPDATE accounts
                SET translations_quota = 7
                WHERE translations_quota IS NULL;

            END IF;

            -- 4) Record migration
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('alter_accounts_set_default_translations_quota_7', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: create_email_sendings_table
-- Description: Track tip email sendings. Must insert record before any send.

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'create_email_sendings_table'
        ) THEN

            CREATE TABLE IF NOT EXISTS email_sendings (
                                                          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                                          email VARCHAR NOT NULL,
                                                          account_id UUID NULL,
                                                          letter_id VARCHAR NOT NULL,

                                                          created_at TIMESTAMP NOT NULL
                                                                              DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),

                                                          sent_at TIMESTAMP NULL,
                                                          last_error TEXT NULL,
                                                          last_failed_at TIMESTAMP NULL,

                                                          CONSTRAINT email_sendings_email_letter_unique UNIQUE (email, letter_id)
            );

            CREATE INDEX IF NOT EXISTS idx_email_sendings_email
                ON email_sendings (email);

            CREATE INDEX IF NOT EXISTS idx_email_sendings_letter_id
                ON email_sendings (letter_id);

            CREATE INDEX IF NOT EXISTS idx_email_sendings_created_at
                ON email_sendings (created_at);

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('create_email_sendings_table', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;


-- Migration: add_email_subscribe_to_accounts
-- Description: Add email_subscribe flag to accounts, default true, backfill existing rows

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_email_subscribe_to_accounts'
        ) THEN

            -- 1. Add column (nullable first to avoid lock issues)
            ALTER TABLE accounts
                ADD COLUMN IF NOT EXISTS email_subscribe BOOLEAN;

            -- 2. Backfill existing rows
            UPDATE accounts
            SET email_subscribe = TRUE
            WHERE email_subscribe IS NULL;

            -- 3. Enforce default + not null
            ALTER TABLE accounts
                ALTER COLUMN email_subscribe SET DEFAULT TRUE,
                ALTER COLUMN email_subscribe SET NOT NULL;

            -- 4. Mark migration applied
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_email_subscribe_to_accounts', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: add_learning_marathons_and_schedules
-- Description: Add learning_marathons + marathon_schedules tables (with constraints + indexes)

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_learning_marathons_and_schedules'
        ) THEN

            -- 1) learning_marathons
            CREATE TABLE IF NOT EXISTS learning_marathons (
                                                              id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                                                              account_id UUID NOT NULL,
                                                              created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                                                              duration INTEGER NOT NULL CHECK (duration > 0),
                                                              status TEXT NOT NULL CHECK (status IN ('completed', 'in_progress', 'failed')),
                                                              CONSTRAINT fk_learning_marathons_account
                                                                  FOREIGN KEY (account_id)
                                                                      REFERENCES accounts(id)
                                                                      ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_learning_marathons_account_id
                ON learning_marathons(account_id);

            CREATE INDEX IF NOT EXISTS idx_learning_marathons_status
                ON learning_marathons(status);


            -- 2) marathon_schedules
            CREATE TABLE IF NOT EXISTS marathon_schedules (
                                                              id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                                                              marathon_id UUID NOT NULL,
                                                              day_number INTEGER NOT NULL CHECK (day_number > 0),
                                                              rule_id VARCHAR(64) NOT NULL,
                                                              day_start_at TIMESTAMP WITH TIME ZONE NOT NULL,
                                                              day_end_at TIMESTAMP WITH TIME ZONE NOT NULL,

                                                              CONSTRAINT fk_marathon_schedules_marathon
                                                                  FOREIGN KEY (marathon_id)
                                                                      REFERENCES learning_marathons(id)
                                                                      ON DELETE CASCADE,

                                                              CONSTRAINT uq_marathon_day
                                                                  UNIQUE (marathon_id, day_number),

                                                              CONSTRAINT chk_day_time
                                                                  CHECK (day_end_at > day_start_at)
            );

            CREATE INDEX IF NOT EXISTS idx_marathon_schedules_marathon_id
                ON marathon_schedules(marathon_id);

            CREATE INDEX IF NOT EXISTS idx_marathon_schedules_rule_id
                ON marathon_schedules(rule_id);


            -- 3) Mark migration applied
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_learning_marathons_and_schedules', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;


-- Migration: add_marathon_schedule_tasks
-- Description: Add marathon_schedule_tasks table (PK, constraints, indexes)

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_marathon_schedule_tasks'
        ) THEN

            CREATE TABLE IF NOT EXISTS marathon_schedule_tasks (
                                                                   marathon_schedule_id UUID NOT NULL,
                                                                   ordinal_number INTEGER NOT NULL CHECK (ordinal_number > 0),
                                                                   rule_id VARCHAR(64) NOT NULL,
                                                                   is_answered BOOLEAN NOT NULL DEFAULT FALSE,

                -- Composite PK
                                                                   CONSTRAINT pk_marathon_schedule_tasks
                                                                       PRIMARY KEY (marathon_schedule_id, ordinal_number),

                -- FK to marathon_schedules
                                                                   CONSTRAINT fk_marathon_schedule_tasks_schedule
                                                                       FOREIGN KEY (marathon_schedule_id)
                                                                           REFERENCES marathon_schedules(id)
                                                                           ON DELETE CASCADE
            );

            -- Helpful indexes
            CREATE INDEX IF NOT EXISTS idx_marathon_schedule_tasks_schedule_id
                ON marathon_schedule_tasks(marathon_schedule_id);

            CREATE INDEX IF NOT EXISTS idx_marathon_schedule_tasks_rule_id
                ON marathon_schedule_tasks(rule_id);

            CREATE INDEX IF NOT EXISTS idx_marathon_schedule_tasks_is_answered
                ON marathon_schedule_tasks(is_answered);

            -- Mark migration applied
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_marathon_schedule_tasks', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: add_marathon_schedules_is_day_completed
-- Description: Add is_day_completed flag to marathon_schedules

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'add_marathon_schedules_is_day_completed'
        ) THEN

            ALTER TABLE marathon_schedules
                ADD COLUMN IF NOT EXISTS is_day_completed BOOLEAN NOT NULL DEFAULT FALSE;

            -- Optional index if you’ll query by completion status
            CREATE INDEX IF NOT EXISTS idx_marathon_schedules_is_day_completed
                ON marathon_schedules(is_day_completed);

            -- Mark migration applied
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('add_marathon_schedules_is_day_completed', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: drop_learning_marathons_status_constraint
-- Description: Drop CHECK constraint on learning_marathons.status (allow new statuses like failed_by_account_status)

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'drop_learning_marathons_status_constraint'
        ) THEN

            -- Drop the status CHECK constraint (created inline, so it has an auto-generated name).
            -- Find it dynamically and drop it safely.
            DO $inner$
                DECLARE
                    _constraint_name TEXT;
                BEGIN
                    SELECT c.conname
                    INTO _constraint_name
                    FROM pg_constraint c
                             JOIN pg_class t ON t.oid = c.conrelid
                             JOIN pg_namespace n ON n.oid = t.relnamespace
                    WHERE t.relname = 'learning_marathons'
                      AND n.nspname = current_schema()
                      AND c.contype = 'c'
                      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
                      AND pg_get_constraintdef(c.oid) ILIKE '%in_progress%'
                      AND pg_get_constraintdef(c.oid) ILIKE '%completed%'
                      AND pg_get_constraintdef(c.oid) ILIKE '%failed%';

                    IF _constraint_name IS NOT NULL THEN
                        EXECUTE format('ALTER TABLE learning_marathons DROP CONSTRAINT %I', _constraint_name);
                    END IF;
                END
            $inner$;

            -- Mark migration applied
            INSERT INTO migrations_history (id, applied_on)
            VALUES ('drop_learning_marathons_status_constraint', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;


-- Migration: remove_email_sendings_email_letter_unique
-- Description: Remove unique constraint to allow multiple send attempts per email + letter.

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'remove_email_sendings_email_letter_unique'
        ) THEN

            -- Drop unique constraint if it exists
            ALTER TABLE email_sendings
                DROP CONSTRAINT IF EXISTS email_sendings_email_letter_unique;

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('remove_email_sendings_email_letter_unique', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: set_daily_translation_limit_to_15
-- Description: Set the free daily practice target and quota default to 15 sentences.

BEGIN;

DO
$$
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM migrations_history
            WHERE id = 'set_daily_translation_limit_to_15'
        ) THEN

            ALTER TABLE accounts
                ALTER COLUMN translation_limit SET DEFAULT 15;

            ALTER TABLE accounts
                ALTER COLUMN translations_quota SET DEFAULT 15;

            UPDATE accounts
            SET
                translations_quota = LEAST(
                    15,
                    GREATEST(0, COALESCE(translations_quota, 0))
                        + GREATEST(0, 15 - COALESCE(translation_limit, 15))
                ),
                translation_limit = 15
            WHERE COALESCE(status, 'free') = 'free'
              AND COALESCE(translation_limit, 0) < 15;

            INSERT INTO migrations_history (id, applied_on)
            VALUES ('set_daily_translation_limit_to_15', (NOW() AT TIME ZONE 'UTC'));

        END IF;
    END
$$;

COMMIT;

-- Migration: free_practice_guest_7_member_10
-- Preserve account_log: registration raises the cap; it never resets recent usage.
BEGIN;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM migrations_history WHERE id = 'free_practice_guest_7_member_10') THEN
        ALTER TABLE accounts ALTER COLUMN translation_limit SET DEFAULT 7;
        ALTER TABLE accounts ALTER COLUMN translations_quota SET DEFAULT 0;
        UPDATE accounts SET translation_limit = CASE WHEN NULLIF(TRIM(email), '') IS NULL THEN 7 ELSE 10 END,
            limit_time_span_seconds = 86400, translations_quota = 0
        WHERE status = 'free';
        CREATE INDEX IF NOT EXISTS idx_account_log_free_checks ON account_log (account_id, action_type, created_at DESC);
        INSERT INTO migrations_history (id, applied_on) VALUES ('free_practice_guest_7_member_10', NOW());
    END IF;
END $$;
COMMIT;

-- Migration: free_practice_guest_5_member_8
-- Keep all previous checks; registration adds three to the cap, not a fresh allowance.
BEGIN;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM migrations_history WHERE id = 'free_practice_guest_5_member_8') THEN
        ALTER TABLE accounts ALTER COLUMN translation_limit SET DEFAULT 5;
        ALTER TABLE accounts ALTER COLUMN translations_quota SET DEFAULT 0;
        UPDATE accounts SET translation_limit = CASE WHEN NULLIF(TRIM(email), '') IS NULL THEN 5 ELSE 8 END,
            limit_time_span_seconds = 86400, translations_quota = 0
        WHERE status = 'free';
        INSERT INTO migrations_history (id, applied_on) VALUES ('free_practice_guest_5_member_8', NOW());
    END IF;
END $$;
COMMIT;

-- Migration: account_log_purchase_source_event
-- Nullable for legacy/client actions; checkout IDs deduplicate confirmed purchase actions.
BEGIN;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM migrations_history WHERE id = 'account_log_purchase_source_event') THEN
        ALTER TABLE account_log ADD COLUMN IF NOT EXISTS source_event_id TEXT;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_account_log_source_event_action
            ON account_log (source_event_id, action_type) WHERE source_event_id IS NOT NULL;
        INSERT INTO migrations_history (id, applied_on) VALUES ('account_log_purchase_source_event', NOW());
    END IF;
END $$;
COMMIT;

-- Migration: apple_app_store_subscriptions
BEGIN;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM migrations_history WHERE id = 'apple_app_store_subscriptions') THEN
        ALTER TABLE accounts ADD COLUMN IF NOT EXISTS payment_provider TEXT CHECK(payment_provider IN ('stripe','apple'));
        ALTER TABLE accounts ADD COLUMN IF NOT EXISTS stripe_subscription_status TEXT;
        ALTER TABLE accounts ADD COLUMN IF NOT EXISTS stripe_entitlement_status TEXT CHECK(stripe_entitlement_status IN ('free','paid','attention'));
        ALTER TABLE accounts ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
        UPDATE accounts SET payment_provider = 'stripe', stripe_entitlement_status = status, stripe_subscription_status = CASE
            WHEN status = 'paid' THEN 'active' WHEN status = 'attention' THEN 'cancellation_requested' ELSE 'canceled' END
            WHERE stripe_customer_id IS NOT NULL AND payment_provider IS NULL;
        CREATE TABLE IF NOT EXISTS apple_purchase_intents (
            token UUID PRIMARY KEY, account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            product_id TEXT NOT NULL, sentence_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS apple_subscriptions (
            environment TEXT NOT NULL CHECK(environment IN ('Production','Sandbox')),
            original_transaction_id TEXT NOT NULL, account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            product_id TEXT NOT NULL, transaction_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('free','paid','attention')),
            entitled_until TIMESTAMPTZ NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
            auto_renew BOOLEAN NOT NULL, observed_at TIMESTAMPTZ NOT NULL, sentence_id TEXT, app_account_token UUID,
            PRIMARY KEY(environment, original_transaction_id)
        );
        CREATE INDEX IF NOT EXISTS idx_apple_subscriptions_account ON apple_subscriptions(account_id, entitled_until DESC);
        CREATE INDEX IF NOT EXISTS idx_apple_purchase_intents_account ON apple_purchase_intents(account_id);
        INSERT INTO migrations_history(id, applied_on) VALUES('apple_app_store_subscriptions', NOW());
    END IF;
END $$;
COMMIT;
