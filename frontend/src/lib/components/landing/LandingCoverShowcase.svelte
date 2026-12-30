<script>
	import { ExternalLink, Gamepad2 } from '@lucide/svelte';
	import GameCover from '#lib/components/app/GameCover.svelte';

	/**
	 * @type {{
	 *   games: import('#lib/api.js').GameSummary[],
	 *   liveSource?: boolean
	 * }}
	 */
	let { games = [], liveSource = false } = $props();

	let selectedIndex = $state(0);
	const selectedGame = $derived(games[selectedIndex] ?? games[0] ?? null);
</script>

<section id="showcase" class="showcase-band" aria-labelledby="showcase-heading">
	<div class="wrap showcase-inner">
		<div class="showcase-head reveal">
			<div class="space-y-4">
				<div class="eyebrow">IGDB Catalog</div>
				<h2 id="showcase-heading" class="section-title">
					Every platform in one place, backed by verified metadata.
				</h2>
			</div>
			<p class="showcase-copy">
				Search main releases, inspect genres and hardware platforms without story spoilers, and
				build a unified personal shelf from PS5 and Switch to PC.
			</p>
		</div>

		<!-- Staggered Cover Gallery -->
		<div class="cover-wall" role="group" aria-label="Featured catalog titles">
			{#each games as game, index (game.id)}
				<button
					type="button"
					onclick={() => (selectedIndex = index)}
					aria-pressed={selectedIndex === index}
					style:--stagger={index}
					class="group cover-item cp-stagger-in {selectedIndex === index ? 'selected' : ''}"
				>
					<GameCover {game} />
					<span class="cover-meta">
						<strong>{game.name}</strong>
						{#if game.release_year}<small>{game.release_year}</small>{/if}
					</span>
				</button>
			{/each}
		</div>

		<!-- Selected Catalog Inspector Strip -->
		{#if selectedGame}
			<div class="inspector glass-panel reveal" aria-live="polite">
				<div class="inspector-main">
					<div class="inspector-thumb">
						<GameCover game={selectedGame} />
					</div>
					<div class="min-w-0 space-y-2">
						<div class="flex flex-wrap items-center gap-2 text-xs text-[var(--mute)]">
							<span>{selectedGame.release_year ?? 'TBA'}</span>
							{#if selectedGame.genres.length > 0}
								<span>· {selectedGame.genres.slice(0, 3).join(' · ')}</span>
							{/if}
						</div>
						<h3 class="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink)]">
							{selectedGame.name}
						</h3>
						{#if selectedGame.platforms.length > 0}
							<p class="inline-flex items-center gap-1.5 text-xs sm:text-sm text-[var(--mute)]">
								<Gamepad2 size={14} class="shrink-0 text-[var(--v)]" />
								<span>{selectedGame.platforms.map((p) => p.abbreviation || p.name).join(' · ')}</span>
							</p>
						{/if}
					</div>
				</div>

				<div class="inspector-side">
					<span class="text-xs text-[var(--mute)]">
						{liveSource ? 'Artwork & metadata via IGDB' : 'IGDB catalog metadata'}
					</span>
					{#if selectedGame.igdb_url}
						<a
							href={selectedGame.igdb_url}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--v)] hover:underline"
						>
							<span>Inspect on IGDB</span>
							<ExternalLink size={13} />
						</a>
					{/if}
				</div>
			</div>
		{/if}
	</div>
</section>

<style>
	.showcase-band {
		border-top: 1px solid var(--line);
		padding-block: clamp(56px, 8vw, 120px);
	}
	.showcase-inner {
		display: grid;
		gap: clamp(28px, 4vw, 48px);
	}
	.showcase-head {
		display: grid;
		grid-template-columns: 1.2fr 0.8fr;
		gap: 2rem;
		align-items: end;
	}
	.section-title {
		font-size: clamp(2rem, 3.8vw, 3.35rem);
		letter-spacing: -0.055em;
		font-weight: 590;
		max-width: 18ch;
	}
	.showcase-copy {
		color: var(--mute);
		font-size: 1rem;
		max-width: 42ch;
	}
	.cover-wall {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: clamp(12px, 1.8vw, 24px);
		align-items: start;
	}
	.cover-item {
		display: grid;
		gap: 10px;
		text-align: left;
		min-width: 0;
		padding: 6px;
		border-radius: 10px;
		border: 1px solid transparent;
	}
	.cover-item:nth-child(even) {
		margin-top: clamp(0px, 1.8vw, 24px);
	}
	.cover-item.selected {
		border-color: var(--v);
		background: var(--surface);
		box-shadow: 0 14px 32px -18px #0004;
	}
	.cover-meta {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.cover-meta strong {
		font-size: 0.84rem;
		font-weight: 600;
		line-height: 1.25;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.cover-meta small {
		font-size: 0.74rem;
		color: var(--mute);
	}
	.inspector {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		padding: clamp(18px, 2.5vw, 28px);
		border-radius: 14px;
	}
	.inspector-main {
		display: flex;
		align-items: center;
		gap: 18px;
		min-width: 0;
	}
	.inspector-thumb {
		width: 66px;
		flex: none;
	}
	.inspector-side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 6px;
	}
	@media (max-width: 980px) {
		.showcase-head {
			grid-template-columns: 1fr;
			gap: 1rem;
		}
		.cover-wall {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.cover-item:nth-child(even) {
			margin-top: 0;
		}
	}
	@media (max-width: 560px) {
		.cover-wall {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.inspector-side {
			align-items: flex-start;
		}
	}
</style>
