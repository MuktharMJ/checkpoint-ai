-- Checkpoint AI — Sprint 08 Phase 1: Fix PL/pgSQL output-variable ambiguity in replace_knowledge_source_chunks
-- Note: Do NOT execute remotely without explicit authorization.

BEGIN;

DROP FUNCTION IF EXISTS public.replace_knowledge_source_chunks(
    BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, INTEGER
);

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
RETURNS TABLE (result_source_id UUID, deleted_count INTEGER)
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
    ON CONFLICT ON CONSTRAINT knowledge_sources_igdb_key_unique DO UPDATE SET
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
        ON CONFLICT ON CONSTRAINT knowledge_chunks_source_index_unique DO UPDATE SET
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

REVOKE ALL ON FUNCTION public.replace_knowledge_source_chunks(
    BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, INTEGER
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.replace_knowledge_source_chunks(
    BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, INTEGER
) TO service_role;

COMMIT;
