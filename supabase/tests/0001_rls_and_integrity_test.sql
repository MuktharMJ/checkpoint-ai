-- Checkpoint AI — Sprint 07 Phase 1: Transaction-Based SQL Integration Test
-- Safe to run in the Supabase SQL Editor: all changes are rolled back at the end.
-- Tests:
--   1. RLS enabled on all 7 tables (including public.user_preferences)
--   2. Automatic profile creation via handle_new_user() trigger
--   3. Trusted backend (service_role) catalog permissions on public.games
--   4. Unauthorized shared catalog mutations blocked for authenticated clients
--   5. Cross-user read & write isolation (RLS)
--   6. Composite foreign key ownership enforcement (relationship injection blocked)
--   7. Anonymous access restrictions (anon can read public.games only)

BEGIN;

DO $$
DECLARE
    v_user_a UUID := gen_random_uuid();
    v_user_b UUID := gen_random_uuid();
    v_test_igdb_id BIGINT := 999999001;
    v_game_a_id UUID;
    v_conv_a_id UUID;
    v_cp_a_id UUID;
    v_count INTEGER;
    v_rls_disabled_count INTEGER;
    v_profile_name TEXT;
    v_blocked BOOLEAN;
BEGIN
    -- ------------------------------------------------------------------------
    -- 1. Verify RLS is enabled on all 7 tables (including user_preferences)
    -- ------------------------------------------------------------------------
    SELECT count(*)
    INTO v_rls_disabled_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN (
          'profiles',
          'user_preferences',
          'games',
          'user_games',
          'checkpoints',
          'conversations',
          'conversation_messages'
      )
      AND c.relrowsecurity IS NOT TRUE;

    IF v_rls_disabled_count <> 0 THEN
        RAISE EXCEPTION 'Expected RLS enabled on all 7 public tables, found % disabled', v_rls_disabled_count;
    END IF;

    -- ------------------------------------------------------------------------
    -- 2. Automatic profile creation via handle_new_user() trigger
    -- ------------------------------------------------------------------------
    INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at
    )
    VALUES
        (
            '00000000-0000-0000-0000-000000000000',
            v_user_a, 'authenticated', 'authenticated',
            'test-user-a-' || v_user_a::text || '@example.invalid',
            '', now(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{"full_name":"  Player Alpha  ","avatar_url":"https://example.invalid/a.png"}'::jsonb,
            now(), now()
        ),
        (
            '00000000-0000-0000-0000-000000000000',
            v_user_b, 'authenticated', 'authenticated',
            'test-user-b-' || v_user_b::text || '@example.invalid',
            '', now(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{"name":"Player Beta"}'::jsonb,
            now(), now()
        );

    SELECT display_name INTO v_profile_name FROM public.profiles WHERE id = v_user_a;
    IF v_profile_name IS DISTINCT FROM 'Player Alpha' THEN
        RAISE EXCEPTION 'Trigger handle_new_user() failed for user_a: got %', v_profile_name;
    END IF;

    SELECT display_name INTO v_profile_name FROM public.profiles WHERE id = v_user_b;
    IF v_profile_name IS DISTINCT FROM 'Player Beta' THEN
        RAISE EXCEPTION 'Trigger handle_new_user() failed for user_b: got %', v_profile_name;
    END IF;

    -- ------------------------------------------------------------------------
    -- 3. Trusted backend (service_role) catalog permissions on public.games
    -- ------------------------------------------------------------------------
    PERFORM set_config('role', 'service_role', true);

    INSERT INTO public.games (igdb_id, name, slug, release_year, genres)
    VALUES (v_test_igdb_id, 'Integration Test Title', 'integration-test-title', 2026, ARRAY['RPG'])
    ON CONFLICT (igdb_id) DO UPDATE SET name = EXCLUDED.name;

    -- ------------------------------------------------------------------------
    -- 4. User A writes own data & tests unauthorized shared catalog mutations
    -- ------------------------------------------------------------------------
    PERFORM set_config('role', 'authenticated', true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

    INSERT INTO public.user_preferences (user_id, theme, default_spoiler_mode, default_hint_level)
    VALUES (v_user_a, 'dark', 'strict', 'nudge');

    INSERT INTO public.user_games (user_id, igdb_id, status)
    VALUES (v_user_a, v_test_igdb_id, 'playing')
    RETURNING id INTO v_game_a_id;

    INSERT INTO public.checkpoints (user_id, user_game_id, igdb_id, client_id, chapter, note)
    VALUES (v_user_a, v_game_a_id, v_test_igdb_id, 'cp_test_1', 'Chapter 1', 'Entered the courtyard')
    RETURNING id INTO v_cp_a_id;

    INSERT INTO public.conversations (user_id, user_game_id, igdb_id, spoiler_mode, hint_level)
    VALUES (v_user_a, v_game_a_id, v_test_igdb_id, 'strict', 'nudge')
    RETURNING id INTO v_conv_a_id;

    INSERT INTO public.conversation_messages (conversation_id, user_id, client_id, role, content)
    VALUES (v_conv_a_id, v_user_a, 'msg_test_1', 'user', 'Where should I look next?');

    -- Unauthorized INSERT on public.games as authenticated
    v_blocked := false;
    BEGIN
        INSERT INTO public.games (igdb_id, name) VALUES (v_test_igdb_id + 1, 'Tampered Game');
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'Security failure: authenticated user was able to INSERT into public.games';
    END IF;

    -- Unauthorized UPDATE on public.games as authenticated
    v_blocked := false;
    BEGIN
        UPDATE public.games SET name = 'Tampered Name' WHERE igdb_id = v_test_igdb_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'Security failure: authenticated user was able to UPDATE public.games';
    END IF;

    -- Unauthorized DELETE on public.games as authenticated
    v_blocked := false;
    BEGIN
        DELETE FROM public.games WHERE igdb_id = v_test_igdb_id;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'Security failure: authenticated user was able to DELETE from public.games';
    END IF;

    -- ------------------------------------------------------------------------
    -- 5. Cross-user read & write isolation (User B cannot see/modify User A)
    -- ------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);

    SELECT count(*) INTO v_count FROM public.user_games WHERE id = v_game_a_id;
    IF v_count <> 0 THEN RAISE EXCEPTION 'RLS failure: user_b read user_a user_games'; END IF;

    SELECT count(*) INTO v_count FROM public.checkpoints WHERE id = v_cp_a_id;
    IF v_count <> 0 THEN RAISE EXCEPTION 'RLS failure: user_b read user_a checkpoints'; END IF;

    SELECT count(*) INTO v_count FROM public.conversations WHERE id = v_conv_a_id;
    IF v_count <> 0 THEN RAISE EXCEPTION 'RLS failure: user_b read user_a conversations'; END IF;

    SELECT count(*) INTO v_count FROM public.conversation_messages WHERE conversation_id = v_conv_a_id;
    IF v_count <> 0 THEN RAISE EXCEPTION 'RLS failure: user_b read user_a conversation_messages'; END IF;

    SELECT count(*) INTO v_count FROM public.user_preferences WHERE user_id = v_user_a;
    IF v_count <> 0 THEN RAISE EXCEPTION 'RLS failure: user_b read user_a user_preferences'; END IF;

    SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_user_a;
    IF v_count <> 0 THEN RAISE EXCEPTION 'RLS failure: user_b read user_a profile'; END IF;

    -- Cross-user UPDATE/DELETE must affect 0 rows
    UPDATE public.user_games SET status = 'dropped' WHERE id = v_game_a_id;
    IF FOUND THEN RAISE EXCEPTION 'RLS failure: user_b updated user_a user_games'; END IF;

    DELETE FROM public.checkpoints WHERE id = v_cp_a_id;
    IF FOUND THEN RAISE EXCEPTION 'RLS failure: user_b deleted user_a checkpoint'; END IF;

    -- Cross-user INSERT spoofing user_id = user_a must fail RLS
    v_blocked := false;
    BEGIN
        INSERT INTO public.user_games (user_id, igdb_id, status)
        VALUES (v_user_a, v_test_igdb_id, 'backlog');
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'RLS failure: user_b inserted user_games for user_a';
    END IF;

    -- ------------------------------------------------------------------------
    -- 6. Composite FK ownership enforcement (relationship injection blocked)
    -- ------------------------------------------------------------------------
    -- User B attempts to attach their own checkpoint to User A's user_game_id
    v_blocked := false;
    BEGIN
        INSERT INTO public.checkpoints (user_id, user_game_id, igdb_id, chapter)
        VALUES (v_user_b, v_game_a_id, v_test_igdb_id, 'Injected Chapter');
    EXCEPTION WHEN foreign_key_violation THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'Composite FK failure: user_b attached checkpoint to user_a user_game_id';
    END IF;

    -- User B attempts to inject a message into User A's conversation_id
    v_blocked := false;
    BEGIN
        INSERT INTO public.conversation_messages (conversation_id, user_id, role, content)
        VALUES (v_conv_a_id, v_user_b, 'user', 'Injected message');
    EXCEPTION WHEN foreign_key_violation THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'Composite FK failure: user_b injected message into user_a conversation_id';
    END IF;

    -- ------------------------------------------------------------------------
    -- 7. Anonymous access restrictions
    -- ------------------------------------------------------------------------
    PERFORM set_config('role', 'anon', true);
    PERFORM set_config('request.jwt.claims', '', true);

    -- anon CAN read public.games
    SELECT count(*) INTO v_count FROM public.games WHERE igdb_id = v_test_igdb_id;
    IF v_count <> 1 THEN
        RAISE EXCEPTION 'Expected anon SELECT on public.games to succeed, got % rows', v_count;
    END IF;

    -- anon CANNOT access user-owned tables (revoked privileges -> insufficient_privilege)
    v_blocked := false;
    BEGIN
        PERFORM count(*) FROM public.user_games;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'Security failure: anon was able to query public.user_games';
    END IF;

    v_blocked := false;
    BEGIN
        PERFORM count(*) FROM public.user_preferences;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := true;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'Security failure: anon was able to query public.user_preferences';
    END IF;

    RAISE NOTICE 'ALL PHASE 1 SQL SECURITY & INTEGRITY CHECKS PASSED (rolling back test data).';
END;
$$;

ROLLBACK;
