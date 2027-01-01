-- Make the usage counters writable only by the server (the generate-teardown
-- function, acting as service_role). Run this BEFORE deploying the function
-- version that calls reserve_teardown / reserve_chat_message.
--
-- Safe to run more than once.

BEGIN;

-- ── usage_limits: users may read their own row and nothing else ─────────────

-- The own-row SELECT policy stays: the frontend shows "n of 5 teardowns today".
DROP POLICY IF EXISTS "Enable insert for users based on user_id" ON public.usage_limits;
DROP POLICY IF EXISTS "Users can update own usage" ON public.usage_limits;

REVOKE ALL ON public.usage_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.usage_limits TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.usage_limits TO service_role;

-- Chat messages sent that day across all teardowns. Users create and delete
-- their own teardown rows, so the per-teardown count alone is not a bound.
ALTER TABLE public.usage_limits
  ADD COLUMN IF NOT EXISTS chat_message_count INTEGER NOT NULL DEFAULT 0;

-- Slots given back that day after a failed generation. Failures can still cost
-- money, so only a limited number are refunded.
ALTER TABLE public.usage_limits
  ADD COLUMN IF NOT EXISTS released_count INTEGER NOT NULL DEFAULT 0;

-- ── teardowns: users may write every column except chat_message_count ───────

-- A column-level REVOKE has no effect while a table-level grant exists, so the
-- table-level grant is replaced by a list of columns. A column added to
-- teardowns later must be granted here too if the frontend writes it.
REVOKE INSERT, UPDATE, TRUNCATE, TRIGGER, REFERENCES
  ON public.teardowns FROM PUBLIC, anon, authenticated;
GRANT
  INSERT (id, user_id, mode, product_name, input_text, output, created_at, is_public),
  UPDATE (id, user_id, mode, product_name, input_text, output, created_at, is_public)
  ON public.teardowns TO authenticated;
GRANT SELECT, UPDATE ON public.teardowns TO service_role;

-- ── Counting functions ──────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.increment_usage(TEXT, DATE);
DROP FUNCTION IF EXISTS public.increment_chat_count(TEXT);

-- Takes one of the user's teardown slots for the current UTC day. Returns the
-- day it was taken from (pass it to release_teardown), or NULL at the limit.
CREATE OR REPLACE FUNCTION public.reserve_teardown(p_user_id UUID, p_limit INTEGER)
RETURNS DATE
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  INSERT INTO public.usage_limits AS u (user_id, date, teardown_count)
  SELECT p_user_id::text, (now() AT TIME ZONE 'UTC')::date, 1
  WHERE p_limit > 0
  ON CONFLICT (user_id, date)
  DO UPDATE SET teardown_count = u.teardown_count + 1
  WHERE u.teardown_count < p_limit
  RETURNING u.date;
$$;

-- Gives a slot back after a failed generation, at most p_max_releases times a
-- day. Returns whether it was given back.
CREATE OR REPLACE FUNCTION public.release_teardown(
  p_user_id UUID,
  p_date DATE,
  p_max_releases INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.usage_limits AS u
  SET teardown_count = u.teardown_count - 1,
      released_count = u.released_count + 1
  WHERE u.user_id = p_user_id::text
    AND u.date = p_date
    AND u.teardown_count > 0
    AND u.released_count < p_max_releases;
  RETURN FOUND;
END;
$$;

-- Counts one chat message against both the teardown and the user's UTC day.
-- Returns 'ok', 'not_found' (missing or not the user's), 'teardown_limit' or
-- 'daily_limit'. Nothing is counted unless the result is 'ok'.
CREATE OR REPLACE FUNCTION public.reserve_chat_message(
  p_user_id UUID,
  p_teardown_id UUID,
  p_teardown_limit INTEGER,
  p_daily_limit INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_used INTEGER;
BEGIN
  -- The row lock makes simultaneous messages on one teardown take turns.
  SELECT t.chat_message_count INTO v_used
  FROM public.teardowns AS t
  WHERE t.id = p_teardown_id AND t.user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;
  IF v_used >= p_teardown_limit THEN
    RETURN 'teardown_limit';
  END IF;

  INSERT INTO public.usage_limits AS u (user_id, date, chat_message_count)
  SELECT p_user_id::text, (now() AT TIME ZONE 'UTC')::date, 1
  WHERE p_daily_limit > 0
  ON CONFLICT (user_id, date)
  DO UPDATE SET chat_message_count = u.chat_message_count + 1
  WHERE u.chat_message_count < p_daily_limit;

  IF NOT FOUND THEN
    RETURN 'daily_limit';
  END IF;

  UPDATE public.teardowns AS t
  SET chat_message_count = t.chat_message_count + 1
  WHERE t.id = p_teardown_id;

  RETURN 'ok';
END;
$$;

-- Postgres lets everyone execute a new function unless told otherwise.
REVOKE ALL ON FUNCTION public.reserve_teardown(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_teardown(UUID, DATE, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_chat_message(UUID, UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_teardown(UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_teardown(UUID, DATE, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_chat_message(UUID, UUID, INTEGER, INTEGER) TO service_role;

COMMIT;

-- Make the API see the new functions immediately.
NOTIFY pgrst, 'reload schema';
