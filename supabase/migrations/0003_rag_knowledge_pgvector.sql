-- Checkpoint AI — Sprint 08 Phase 1: pgvector RAG Knowledge Foundation
-- Note: Do NOT execute remotely without explicit authorization.

BEGIN;

-- ============================================================================
-- 1. Enable pgvector in Supabase extensions schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- ============================================================================
-- 2. Curated Knowledge Sources Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.knowledge_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    igdb_id BIGINT NOT NULL REFERENCES public.games(igdb_id) ON DELETE CASCADE,
    source_key TEXT NOT NULL,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'curated_guide'
        CHECK (source_type IN ('curated_guide', 'mechanic_reference', 'progression_index')),
    source_url TEXT,
    attribution TEXT NOT NULL,
    license TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT knowledge_sources_igdb_key_unique UNIQUE (igdb_id, source_key),
    CONSTRAINT knowledge_sources_id_igdb_unique UNIQUE (id, igdb_id)
);

CREATE INDEX IF NOT EXISTS idx_knowledge_sources_igdb_id
    ON public.knowledge_sources (igdb_id);

DROP TRIGGER IF EXISTS set_knowledge_sources_updated_at ON public.knowledge_sources;
CREATE TRIGGER set_knowledge_sources_updated_at
    BEFORE UPDATE ON public.knowledge_sources
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. Knowledge Chunks & Vector Embeddings Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id UUID NOT NULL,
    igdb_id BIGINT NOT NULL REFERENCES public.games(igdb_id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    section_title TEXT,
    chapter_label TEXT,
    progression_order INTEGER NOT NULL DEFAULT 0 CHECK (progression_order >= 0),
    spoiler_level TEXT NOT NULL DEFAULT 'none'
        CHECK (spoiler_level IN ('none', 'early', 'mid', 'late', 'endgame')),
    content TEXT NOT NULL,
    token_count INTEGER NOT NULL CHECK (token_count >= 0),
    content_hash TEXT NOT NULL,
    embedding extensions.vector(1536) NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding_dimensions INTEGER NOT NULL DEFAULT 1536 CHECK (embedding_dimensions = 1536),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT knowledge_chunks_source_game_fk
        FOREIGN KEY (source_id, igdb_id)
        REFERENCES public.knowledge_sources(id, igdb_id)
        ON DELETE CASCADE,
    CONSTRAINT knowledge_chunks_source_index_unique UNIQUE (source_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_igdb_order
    ON public.knowledge_chunks (igdb_id, progression_order);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_content_hash
    ON public.knowledge_chunks (content_hash);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
    ON public.knowledge_chunks USING hnsw (embedding extensions.vector_cosine_ops);

DROP TRIGGER IF EXISTS set_knowledge_chunks_updated_at ON public.knowledge_chunks;
CREATE TRIGGER set_knowledge_chunks_updated_at
    BEFORE UPDATE ON public.knowledge_chunks
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. Atomic Service-Role Ingestion RPC
-- ============================================================================

CREATE OR REPLACE FUNCTION public.replace_knowledge_source_chunks(
    p_igdb_id BIGINT,
    p_source_key TEXT,
    p_title TEXT,
    p_source_type TEXT,
    p_source_url TEXT,
    p_attribution TEXT,
    p_license TEXT,
    p_content_hash TEXT,
    p_chunks JSONB,
    p_max_chunk_index INTEGER
)
RETURNS TABLE (source_id UUID, deleted_count INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_source_id UUID;
    v_deleted INTEGER := 0;
BEGIN
    INSERT INTO public.knowledge_sources (
        igdb_id, source_key, title, source_type, source_url, attribution, license, content_hash
    )
    VALUES (
        p_igdb_id, p_source_key, p_title, p_source_type, p_source_url, p_attribution, p_license, p_content_hash
    )
    ON CONFLICT (igdb_id, source_key) DO UPDATE SET
        title = EXCLUDED.title,
        source_type = EXCLUDED.source_type,
        source_url = EXCLUDED.source_url,
        attribution = EXCLUDED.attribution,
        license = EXCLUDED.license,
        content_hash = EXCLUDED.content_hash
    RETURNING id INTO v_source_id;

    IF p_chunks IS NOT NULL AND pg_catalog.jsonb_array_length(p_chunks) > 0 THEN
        INSERT INTO public.knowledge_chunks (
            source_id,
            igdb_id,
            chunk_index,
            section_title,
            chapter_label,
            progression_order,
            spoiler_level,
            content,
            token_count,
            content_hash,
            embedding,
            embedding_model,
            embedding_dimensions,
            metadata
        )
        SELECT
            v_source_id,
            p_igdb_id,
            (c ->> 'chunk_index')::INTEGER,
            c ->> 'section_title',
            c ->> 'chapter_label',
            (c ->> 'progression_order')::INTEGER,
            c ->> 'spoiler_level',
            c ->> 'content',
            (c ->> 'token_count')::INTEGER,
            c ->> 'content_hash',
            (c ->> 'embedding')::extensions.vector(1536),
            c ->> 'embedding_model',
            (c ->> 'embedding_dimensions')::INTEGER,
            COALESCE(c -> 'metadata', '{}'::JSONB)
        FROM pg_catalog.jsonb_array_elements(p_chunks) AS c
        ON CONFLICT (source_id, chunk_index) DO UPDATE SET
            igdb_id = EXCLUDED.igdb_id,
            section_title = EXCLUDED.section_title,
            chapter_label = EXCLUDED.chapter_label,
            progression_order = EXCLUDED.progression_order,
            spoiler_level = EXCLUDED.spoiler_level,
            content = EXCLUDED.content,
            token_count = EXCLUDED.token_count,
            content_hash = EXCLUDED.content_hash,
            embedding = EXCLUDED.embedding,
            embedding_model = EXCLUDED.embedding_model,
            embedding_dimensions = EXCLUDED.embedding_dimensions,
            metadata = EXCLUDED.metadata;
    END IF;

    DELETE FROM public.knowledge_chunks
    WHERE public.knowledge_chunks.source_id = v_source_id
      AND public.knowledge_chunks.chunk_index > p_max_chunk_index;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN QUERY SELECT v_source_id, v_deleted;
END;
$$;

-- ============================================================================
-- 5. Row-Level Security & Strict Service-Role-Only Access
-- ============================================================================

ALTER TABLE public.knowledge_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.knowledge_sources FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.knowledge_chunks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.replace_knowledge_source_chunks(
    BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, INTEGER
) FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.knowledge_sources TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.knowledge_chunks TO service_role;
GRANT EXECUTE ON FUNCTION public.replace_knowledge_source_chunks(
    BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, INTEGER
) TO service_role;

COMMIT;
