-- Checkpoint AI — Sprint 08 Phase 2: Service-Role-Only Spoiler-Aware Vector Retrieval RPC
-- Note: Do NOT execute remotely without explicit authorization.

BEGIN;

CREATE OR REPLACE FUNCTION public.match_knowledge_chunks(
    p_igdb_id BIGINT,
    p_query_embedding extensions.vector(1536),
    p_embedding_model TEXT,
    p_max_progression_order INTEGER DEFAULT 0,
    p_allowed_spoiler_levels TEXT[] DEFAULT ARRAY['none']::TEXT[],
    p_match_threshold DOUBLE PRECISION DEFAULT 0.25,
    p_match_count INTEGER DEFAULT 4
)
RETURNS TABLE (
    chunk_id UUID,
    source_id UUID,
    igdb_id BIGINT,
    source_key TEXT,
    source_title TEXT,
    source_type TEXT,
    attribution TEXT,
    license TEXT,
    chunk_index INTEGER,
    section_title TEXT,
    chapter_label TEXT,
    progression_order INTEGER,
    spoiler_level TEXT,
    content TEXT,
    similarity DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_igdb_id IS NULL OR p_igdb_id < 1 THEN
        RAISE EXCEPTION 'p_igdb_id must be a positive integer';
    END IF;
    IF p_query_embedding IS NULL THEN
        RAISE EXCEPTION 'p_query_embedding must not be null';
    END IF;
    IF COALESCE(pg_catalog.btrim(p_embedding_model), '') = '' THEN
        RAISE EXCEPTION 'p_embedding_model must not be empty';
    END IF;
    IF p_max_progression_order IS NULL OR p_max_progression_order < 0 THEN
        RAISE EXCEPTION 'p_max_progression_order must be >= 0';
    END IF;
    IF p_allowed_spoiler_levels IS NULL OR pg_catalog.cardinality(p_allowed_spoiler_levels) = 0 THEN
        RAISE EXCEPTION 'p_allowed_spoiler_levels must not be empty';
    END IF;
    IF p_match_threshold IS NULL OR p_match_threshold < 0.0 OR p_match_threshold > 1.0 THEN
        RAISE EXCEPTION 'p_match_threshold must be between 0.0 and 1.0';
    END IF;
    IF p_match_count IS NULL OR p_match_count < 1 OR p_match_count > 10 THEN
        RAISE EXCEPTION 'p_match_count must be between 1 and 10';
    END IF;

    RETURN QUERY
    SELECT
        kc.id AS chunk_id,
        kc.source_id,
        kc.igdb_id,
        ks.source_key,
        ks.title AS source_title,
        ks.source_type,
        ks.attribution,
        ks.license,
        kc.chunk_index,
        kc.section_title,
        kc.chapter_label,
        kc.progression_order,
        kc.spoiler_level,
        kc.content,
        (1.0 - (kc.embedding OPERATOR(extensions.<=>) p_query_embedding))::DOUBLE PRECISION AS similarity
    FROM public.knowledge_chunks AS kc
    INNER JOIN public.knowledge_sources AS ks
        ON ks.id = kc.source_id
       AND ks.igdb_id = kc.igdb_id
    WHERE kc.igdb_id = p_igdb_id
      AND kc.embedding_model = p_embedding_model
      AND kc.embedding_dimensions = 1536
      AND kc.progression_order <= p_max_progression_order
      AND kc.spoiler_level = ANY(p_allowed_spoiler_levels)
      AND (1.0 - (kc.embedding OPERATOR(extensions.<=>) p_query_embedding)) >= p_match_threshold
    ORDER BY kc.embedding OPERATOR(extensions.<=>) p_query_embedding ASC
    LIMIT p_match_count;
END;
$$;

REVOKE ALL ON FUNCTION public.match_knowledge_chunks(
    BIGINT, extensions.vector(1536), TEXT, INTEGER, TEXT[], DOUBLE PRECISION, INTEGER
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.match_knowledge_chunks(
    BIGINT, extensions.vector(1536), TEXT, INTEGER, TEXT[], DOUBLE PRECISION, INTEGER
) TO service_role;

-- Persist grounding metadata and retrieved citations on conversation messages
ALTER TABLE public.conversation_messages
    ADD COLUMN IF NOT EXISTS grounding_status TEXT,
    ADD COLUMN IF NOT EXISTS grounding_note TEXT,
    ADD COLUMN IF NOT EXISTS citations JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMIT;
