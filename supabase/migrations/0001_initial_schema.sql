-- Checkpoint AI — Sprint 07 Phase 1: Initial Supabase Foundation Schema
-- Note: Do NOT execute remotely without explicit authorization.

BEGIN;

-- ============================================================================
-- 1. Hardened Trigger Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = pg_catalog.now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    raw_name TEXT;
    raw_avatar TEXT;
BEGIN
    raw_name := NULLIF(
        pg_catalog.btrim(
            COALESCE(
                NEW.raw_user_meta_data ->> 'full_name',
                NEW.raw_user_meta_data ->> 'name',
                ''
            )
        ),
        ''
    );

    raw_avatar := NULLIF(
        pg_catalog.btrim(
            COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')
        ),
        ''
    );

    INSERT INTO public.profiles (id, display_name, avatar_url)
    VALUES (
        NEW.id,
        pg_catalog.left(raw_name, 120),
        pg_catalog.left(raw_avatar, 500)
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon, authenticated;

-- ============================================================================
-- 2. User Profiles & Preferences
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT CHECK (display_name IS NULL OR char_length(display_name) <= 120),
    avatar_url TEXT CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE IF NOT EXISTS public.user_preferences (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
    default_spoiler_mode TEXT NOT NULL DEFAULT 'strict' CHECK (default_spoiler_mode IN ('strict', 'standard')),
    default_hint_level TEXT NOT NULL DEFAULT 'nudge' CHECK (default_hint_level IN ('nudge', 'guided', 'direct')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_user_preferences_updated_at
    BEFORE UPDATE ON public.user_preferences
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. Shared IGDB Game Catalog (Trusted Backend Ingestion Only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.games (
    igdb_id BIGINT PRIMARY KEY CHECK (igdb_id > 0),
    name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    slug TEXT,
    cover_url TEXT,
    cover_url_2x TEXT,
    release_date DATE,
    release_year INTEGER,
    genres TEXT[] NOT NULL DEFAULT '{}',
    platforms JSONB NOT NULL DEFAULT '[]'::jsonb,
    summary TEXT,
    igdb_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER set_games_updated_at
    BEFORE UPDATE ON public.games
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. User Game Libraries, Checkpoints & AI Conversations
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    igdb_id BIGINT NOT NULL REFERENCES public.games(igdb_id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'backlog' CHECK (status IN ('playing', 'completed', 'backlog', 'dropped')),
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT user_games_user_igdb_unique UNIQUE (user_id, igdb_id),
    CONSTRAINT user_games_ownership_fk_target UNIQUE (id, user_id, igdb_id)
);

CREATE INDEX IF NOT EXISTS idx_user_games_user_status_updated
    ON public.user_games (user_id, status, updated_at DESC);

CREATE TRIGGER set_user_games_updated_at
    BEFORE UPDATE ON public.user_games
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.checkpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    user_game_id UUID NOT NULL,
    igdb_id BIGINT NOT NULL,
    client_id TEXT CHECK (client_id IS NULL OR char_length(client_id) <= 100),
    chapter TEXT CHECK (chapter IS NULL OR char_length(chapter) <= 120),
    mission TEXT CHECK (mission IS NULL OR char_length(mission) <= 160),
    location TEXT CHECK (location IS NULL OR char_length(location) <= 160),
    note TEXT CHECK (note IS NULL OR char_length(note) <= 1500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT checkpoints_has_content CHECK (
        chapter IS NOT NULL OR mission IS NOT NULL OR location IS NOT NULL OR note IS NOT NULL
    ),
    CONSTRAINT checkpoints_user_client_id_unique UNIQUE (user_id, client_id),
    CONSTRAINT checkpoints_user_game_ownership_fk
        FOREIGN KEY (user_game_id, user_id, igdb_id)
        REFERENCES public.user_games (id, user_id, igdb_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_checkpoints_user_game_created
    ON public.checkpoints (user_game_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_checkpoints_user_igdb_created
    ON public.checkpoints (user_id, igdb_id, created_at DESC);

CREATE TRIGGER set_checkpoints_updated_at
    BEFORE UPDATE ON public.checkpoints
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    user_game_id UUID NOT NULL,
    igdb_id BIGINT NOT NULL,
    spoiler_mode TEXT NOT NULL DEFAULT 'strict' CHECK (spoiler_mode IN ('strict', 'standard')),
    hint_level TEXT NOT NULL DEFAULT 'nudge' CHECK (hint_level IN ('nudge', 'guided', 'direct')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT conversations_user_igdb_unique UNIQUE (user_id, igdb_id),
    CONSTRAINT conversations_ownership_fk_target UNIQUE (id, user_id),
    CONSTRAINT conversations_user_game_ownership_fk
        FOREIGN KEY (user_game_id, user_id, igdb_id)
        REFERENCES public.user_games (id, user_id, igdb_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
    ON public.conversations (user_id, updated_at DESC);

CREATE TRIGGER set_conversations_updated_at
    BEFORE UPDATE ON public.conversations
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.conversation_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    client_id TEXT CHECK (client_id IS NULL OR char_length(client_id) <= 100),
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL CHECK (char_length(trim(content)) > 0),
    model TEXT,
    incomplete BOOLEAN NOT NULL DEFAULT false,
    spoiler_flagged BOOLEAN NOT NULL DEFAULT false,
    checkpoint_snapshot JSONB,
    citations JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT conversation_messages_user_client_id_unique UNIQUE (user_id, client_id),
    CONSTRAINT conversation_messages_conversation_ownership_fk
        FOREIGN KEY (conversation_id, user_id)
        REFERENCES public.conversations (id, user_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_conversation_messages_conv_created
    ON public.conversation_messages (conversation_id, created_at ASC);

-- ============================================================================
-- 5. Row-Level Security (RLS)
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;

-- Shared games catalog: read-only for clients; writes reserved for trusted backend service_role
CREATE POLICY "games_select_public"
    ON public.games FOR SELECT
    TO anon, authenticated
    USING (true);

-- Profiles: strict self-ownership
CREATE POLICY "profiles_select_own"
    ON public.profiles FOR SELECT
    TO authenticated
    USING ((select auth.uid()) = id);

CREATE POLICY "profiles_insert_own"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK ((select auth.uid()) = id);

CREATE POLICY "profiles_update_own"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING ((select auth.uid()) = id)
    WITH CHECK ((select auth.uid()) = id);

CREATE POLICY "profiles_delete_own"
    ON public.profiles FOR DELETE
    TO authenticated
    USING ((select auth.uid()) = id);

-- User Preferences: strict self-ownership
CREATE POLICY "user_preferences_select_own"
    ON public.user_preferences FOR SELECT
    TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY "user_preferences_insert_own"
    ON public.user_preferences FOR INSERT
    TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "user_preferences_update_own"
    ON public.user_preferences FOR UPDATE
    TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "user_preferences_delete_own"
    ON public.user_preferences FOR DELETE
    TO authenticated
    USING ((select auth.uid()) = user_id);

-- User Games: strict self-ownership
CREATE POLICY "user_games_select_own"
    ON public.user_games FOR SELECT
    TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY "user_games_insert_own"
    ON public.user_games FOR INSERT
    TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "user_games_update_own"
    ON public.user_games FOR UPDATE
    TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "user_games_delete_own"
    ON public.user_games FOR DELETE
    TO authenticated
    USING ((select auth.uid()) = user_id);

-- Checkpoints: strict self-ownership
CREATE POLICY "checkpoints_select_own"
    ON public.checkpoints FOR SELECT
    TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY "checkpoints_insert_own"
    ON public.checkpoints FOR INSERT
    TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "checkpoints_update_own"
    ON public.checkpoints FOR UPDATE
    TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "checkpoints_delete_own"
    ON public.checkpoints FOR DELETE
    TO authenticated
    USING ((select auth.uid()) = user_id);

-- Conversations: strict self-ownership
CREATE POLICY "conversations_select_own"
    ON public.conversations FOR SELECT
    TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY "conversations_insert_own"
    ON public.conversations FOR INSERT
    TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "conversations_update_own"
    ON public.conversations FOR UPDATE
    TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "conversations_delete_own"
    ON public.conversations FOR DELETE
    TO authenticated
    USING ((select auth.uid()) = user_id);

-- Conversation Messages: strict self-ownership
CREATE POLICY "conversation_messages_select_own"
    ON public.conversation_messages FOR SELECT
    TO authenticated
    USING ((select auth.uid()) = user_id);

CREATE POLICY "conversation_messages_insert_own"
    ON public.conversation_messages FOR INSERT
    TO authenticated
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "conversation_messages_update_own"
    ON public.conversation_messages FOR UPDATE
    TO authenticated
    USING ((select auth.uid()) = user_id)
    WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "conversation_messages_delete_own"
    ON public.conversation_messages FOR DELETE
    TO authenticated
    USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 6. Explicit Table Privileges (Least-Privilege Grants & Revocations)
-- ============================================================================

REVOKE ALL ON TABLE
    public.profiles,
    public.user_preferences,
    public.games,
    public.user_games,
    public.checkpoints,
    public.conversations,
    public.conversation_messages
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.games TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.profiles,
    public.user_preferences,
    public.user_games,
    public.checkpoints,
    public.conversations,
    public.conversation_messages
TO authenticated;

COMMIT;
