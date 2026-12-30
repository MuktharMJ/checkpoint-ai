<script>
	import { page } from '$app/state';
	import { ArrowRight, AudioLines, Bookmark, Clock, Gamepad2 } from '@lucide/svelte';
	import { fetchGameDetails } from '#lib/api.js';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import { getGameAmbientPalette } from '#lib/utils/ambientColor.js';
	import GameCover from '../app/GameCover.svelte';
	import StatusBadge from '#lib/components/app/StatusBadge.svelte';

	/**
	 * @type {{
	 *   featured: import('#lib/stores/storageAdapter.js').LibraryEntry,
	 *   others?: import('#lib/stores/storageAdapter.js').LibraryEntry[],
	 *   onSelectGame: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void,
	 *   onLogCheckpoint?: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void,
	 *   onAskCompanion?: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void,
	 *   onSpotlightGame?: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void
	 * }}
	 */
	let {
		featured,
		others = [],
		onSelectGame,
		onLogCheckpoint,
		onAskCompanion,
		onSpotlightGame
	} = $props();

	/** @type {Record<number, string | null>} */
	let fetchedArtworkById = $state({});
	let artworkFailed = $state(false);

	const landscapeArtwork = $derived(
		artworkFailed ? null : featured.artwork_url || fetchedArtworkById[featured.id] || null
	);
	const fallbackCover = $derived(featured.cover_url_2x || featured.cover_url || null);
	const ambient = $derived(getGameAmbientPalette(featured));
	const latestCheckpoint = $derived(libraryStore.getLatestCheckpoint(featured.id));

	const dateFormatter = new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	/**
	 * @param {string} iso
	 */
	function formatDateTime(iso) {
		try {
			return dateFormatter.format(new Date(iso));
		} catch {
			return iso;
		}
	}

	$effect(() => {
		const id = featured.id;
		artworkFailed = false;

		// Only lazily enrich missing landscape artwork when signed in, never loop or write DB
		if (featured.artwork_url || id in fetchedArtworkById || !page.data.user) {
			return;
		}

		const controller = new AbortController();
		fetchGameDetails(id, { signal: controller.signal })
			.then((detail) => {
				fetchedArtworkById = {
					...fetchedArtworkById,
					[id]: detail.artwork_url ?? null
				};
			})
			.catch(() => {
				// Graceful fallback to blurred cover art when offline or unconfigured
			});

		return () => controller.abort();
	});
</script>

<section aria-label="Continue playing" class="space-y-4">
	<div class="flex items-center justify-between gap-4">
		<span class="eyebrow">Continue playing</span>
		<a
			href="/library"
			class="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mute)] hover:text-[var(--ink)] transition-colors no-underline"
		>
			<span>Manage library</span>
			<ArrowRight size={14} />
		</a>
	</div>

	<article
		class="hero-card glass-panel"
		style={`--amb-1: ${ambient.primary}; --amb-2: ${ambient.secondary};`}
	>
		<!-- Game-specific Ambient Lighting Wash -->
		<div
			aria-hidden="true"
			class="ambient-wash"
			style="background:
				radial-gradient(64% 82% at 80% 24%, rgba(var(--amb-1), 0.28) 0%, transparent 72%),
				radial-gradient(50% 62% at 18% 84%, rgba(var(--amb-2), 0.16) 0%, transparent 70%);"
		></div>

		<!-- Landscape Promotional Artwork (preferred) or Blurred Cover Fallback -->
		{#if landscapeArtwork}
			<img
				src={landscapeArtwork}
				alt=""
				class="promo-art"
				onerror={() => (artworkFailed = true)}
			/>
		{:else if fallbackCover}
			<img
				src={fallbackCover}
				alt=""
				class="blurred-cover"
				onerror={(e) => e.currentTarget.setAttribute('hidden', '')}
			/>
		{/if}

		<div aria-hidden="true" class="hero-scrim"></div>

		<div class="hero-grid">
			<div class="hero-content">
				<div class="flex flex-wrap items-center gap-3 text-xs text-[var(--mute)]">
					<StatusBadge status={featured.status} />
					{#if featured.release_year}
						<span>{featured.release_year}</span>
					{/if}
					{#if featured.genres.length > 0}
						<span>· {featured.genres.slice(0, 2).join(' · ')}</span>
					{/if}
				</div>

				<h2 class="hero-title">
					<button type="button" onclick={() => onSelectGame(featured)}>
						{featured.name}
					</button>
				</h2>

				{#if featured.platforms.length > 0}
					<p class="platforms">
						<Gamepad2 size={14} />
						<span>{featured.platforms.slice(0, 4).map((p) => p.abbreviation || p.name).join(' · ')}</span>
					</p>
				{/if}

				<!-- Selective Glass Checkpoint HUD -->
				<div class="checkpoint-hud glass-panel">
					{#if latestCheckpoint}
						<div class="hud-head">
							<span class="hud-label">Latest checkpoint</span>
							<span class="hud-time">
								<Clock size={12} />
								<time datetime={latestCheckpoint.createdAt}>{formatDateTime(latestCheckpoint.createdAt)}</time>
							</span>
						</div>
						<p class="hud-title">
							{[latestCheckpoint.chapter, latestCheckpoint.mission, latestCheckpoint.location]
								.filter(Boolean)
								.join(' · ') || 'Saved Checkpoint'}
						</p>
						{#if latestCheckpoint.note}
							<p class="hud-note line-clamp-2">{latestCheckpoint.note}</p>
						{/if}
					{:else}
						<div class="hud-head">
							<span class="hud-label">Ready to resume</span>
						</div>
						<p class="hud-note">Log your chapter, quest, or next move so you never lose your place.</p>
					{/if}

					<div class="flex flex-wrap items-center gap-2.5 pt-2">
						<button type="button" class="button" onclick={() => onLogCheckpoint?.(featured)}>
							<Bookmark size={16} />Log checkpoint
						</button>
						<button type="button" class="button secondary" onclick={() => onAskCompanion?.(featured)}>
							<AudioLines size={16} />Ask companion
						</button>
						<button
							type="button"
							class="text-xs font-medium text-[var(--mute)] hover:text-[var(--ink)] px-2 py-2 cursor-pointer"
							onclick={() => onSelectGame(featured)}
						>
							View details
						</button>
					</div>
				</div>
			</div>

			<button
				type="button"
				class="group poster-stage"
				onclick={() => onSelectGame(featured)}
				aria-label={'View ' + featured.name + ' details'}
			>
				<GameCover game={featured} eager />
			</button>
		</div>
	</article>

	{#if others.length}
		<div class="playing-strip" role="group" aria-label="Switch active game">
			<span class="playing-label">Also playing ({others.length})</span>
			{#each others as game (game.id)}
				<button type="button" class="playing-chip" onclick={() => onSpotlightGame?.(game)}>
					<span class="chip-cover"><GameCover {game} /></span>
					<span class="chip-text">
						<strong>{game.name}</strong>
						{#if libraryStore.getLatestCheckpoint(game.id)}
							<small>
								{libraryStore.getLatestCheckpoint(game.id)?.chapter ||
									libraryStore.getLatestCheckpoint(game.id)?.location ||
									'Checkpoint saved'}
							</small>
						{/if}
					</span>
				</button>
			{/each}
		</div>
	{/if}
</section>

<style>
	.hero-card {
		position: relative;
		isolation: isolate;
		overflow: hidden;
		border-radius: 16px;
		padding: clamp(24px, 4vw, 56px);
		min-height: 410px;
		display: flex;
		align-items: flex-end;
	}
	.ambient-wash {
		position: absolute;
		inset: 0;
		z-index: -3;
		pointer-events: none;
	}
	.promo-art {
		position: absolute;
		right: 0;
		top: 0;
		width: min(72%, 900px);
		height: 100%;
		object-fit: cover;
		object-position: center;
		opacity: 0.85;
		z-index: -2;
		pointer-events: none;
		-webkit-mask-image: linear-gradient(to right, transparent 0%, rgba(0, 0, 0, 0.55) 18%, black 40%);
		mask-image: linear-gradient(to right, transparent 0%, rgba(0, 0, 0, 0.55) 18%, black 40%);
	}
	.blurred-cover {
		position: absolute;
		inset: -12%;
		width: 124%;
		height: 124%;
		object-fit: cover;
		filter: blur(44px);
		opacity: 0.34;
		z-index: -2;
		pointer-events: none;
	}
	.hero-scrim {
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
		background:
			linear-gradient(90deg, var(--surface) 0%, var(--glass-bg) 42%, transparent 86%),
			linear-gradient(180deg, transparent 48%, var(--glass-bg) 100%);
	}
	.hero-grid {
		width: 100%;
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: clamp(24px, 4vw, 60px);
	}
	.hero-content {
		flex: 1;
		min-width: 0;
		max-width: 640px;
		display: grid;
		gap: 14px;
	}
	.hero-title {
		font-size: clamp(2.1rem, 4.2vw, 3.85rem);
		line-height: 1.04;
		letter-spacing: -0.05em;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.hero-title button {
		text-align: left;
	}
	.platforms {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 0.85rem;
		color: var(--mute);
	}
	.checkpoint-hud {
		margin-top: 6px;
		padding: 18px 20px;
		border-radius: 12px;
		border-left: 3px solid var(--signal);
		display: grid;
		gap: 6px;
	}
	.hud-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.hud-label {
		font-size: 0.72rem;
		font-weight: 650;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--v);
	}
	.hud-time {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 0.76rem;
		color: var(--mute);
	}
	.hud-title {
		font-weight: 600;
		font-size: 0.96rem;
		color: var(--ink);
	}
	.hud-note {
		font-size: 0.88rem;
		color: var(--mute);
		white-space: pre-wrap;
	}
	.poster-stage {
		width: clamp(148px, 16vw, 210px);
		flex: none;
		border-radius: 8px;
		box-shadow: 0 22px 36px -14px #0008;
	}
	.playing-strip {
		display: flex;
		align-items: center;
		gap: 14px;
		overflow-x: auto;
		padding: 4px 2px;
	}
	.playing-label {
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--mute);
		white-space: nowrap;
	}
	.playing-chip {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		padding: 6px 12px 6px 6px;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--surface);
		text-align: left;
		max-width: 220px;
	}
	.playing-chip:hover {
		border-color: var(--v);
		background: var(--surface-elevated);
	}
	.chip-cover {
		width: 30px;
		flex: none;
	}
	.chip-text {
		min-width: 0;
		display: grid;
	}
	.chip-text strong {
		font-size: 0.82rem;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chip-text small {
		font-size: 0.72rem;
		color: var(--mute);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	@media (max-width: 820px) {
		.hero-grid {
			flex-direction: column-reverse;
			align-items: start;
		}
		.promo-art {
			width: 100%;
			opacity: 0.42;
			-webkit-mask-image: linear-gradient(to bottom, black 25%, transparent 90%);
			mask-image: linear-gradient(to bottom, black 25%, transparent 90%);
		}
		.poster-stage {
			width: 120px;
		}
	}
</style>
