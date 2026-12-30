<script>
	import { AudioLines, Bookmark, Clock, Compass } from '@lucide/svelte';
	import { getGameAmbientPalette } from '#lib/utils/ambientColor.js';
	import GameCover from '#lib/components/app/GameCover.svelte';

	/**
	 * @type {{
	 *   games: import('#lib/api.js').GameSummary[]
	 * }}
	 */
	let { games = [] } = $props();

	const sampleLogs = [
		{
			status: 'Playing',
			checkpoint: 'Chapter 10 · The Twelve Towers · Madagascar',
			note: 'Winch puzzle across the volcanic ridge before approaching the shoreline tower.',
			updated: '2 hours ago'
		},
		{
			status: 'Playing',
			checkpoint: 'Stormveil Gate · Limgrave',
			note: 'Hold parry until Margit lowers his cane in phase one; stock Sacred Tears in Weeping Peninsula.',
			updated: 'Yesterday'
		},
		{
			status: 'Playing',
			checkpoint: 'Biome 2 · Asphodel',
			note: 'Testing Athena Dash deflect with Artemis Attack boon; unlock third Death Defiance at Mirror.',
			updated: '3 days ago'
		}
	];

	const previewItems = $derived(games.slice(0, 3));
	let activeIndex = $state(0);

	const activeGame = $derived(previewItems[activeIndex] ?? previewItems[0] ?? null);
	const activeLog = $derived(sampleLogs[activeIndex] ?? sampleLogs[0]);
	const ambient = $derived(getGameAmbientPalette(/** @type {any} */ (activeGame)));
</script>

<section class="hub-preview-band" aria-labelledby="hub-preview-heading">
	<div class="wrap space-y-8">
		<div class="hub-head reveal">
			<div class="space-y-4">
				<div class="eyebrow">Personal Gaming Hub</div>
				<h2 id="hub-preview-heading" class="section-title">
					Your active games, checkpoint trail, and companion in one workspace.
				</h2>
			</div>
			<p class="hub-copy">
				Preview how the Continue Playing dashboard adapts ambient lighting to your featured cover,
				keeps your latest save visible, and lets you switch active campaigns instantly.
			</p>
		</div>

		{#if activeGame}
			<div class="hub-frame glass-panel reveal">
				<!-- Simulated Mini Workspace Chrome -->
				<div class="frame-chrome">
					<span class="chrome-label">Overview · Interactive preview</span>
					<div class="chrome-tabs" role="group" aria-label="Switch sample spotlight game">
						{#each previewItems as item, idx (item.id)}
							<button
								type="button"
								aria-pressed={idx === activeIndex}
								onclick={() => (activeIndex = idx)}
								class="chrome-tab {idx === activeIndex ? 'active' : ''}"
							>
								{item.name}
							</button>
						{/each}
					</div>
				</div>

				<!-- Mini Continue Playing Hero -->
				<div
					class="mini-hero"
					style={`--amb-1: ${ambient.primary}; --amb-2: ${ambient.secondary};`}
				>
					<div
						aria-hidden="true"
						class="mini-ambient"
						style="background:
							radial-gradient(62% 80% at 80% 24%, rgba(var(--amb-1), 0.28) 0%, transparent 72%),
							radial-gradient(50% 60% at 18% 82%, rgba(var(--amb-2), 0.16) 0%, transparent 70%);"
					></div>

					{#if activeGame.artwork_url}
						<img src={activeGame.artwork_url} alt="" class="mini-promo" />
					{:else if activeGame.cover_url_2x || activeGame.cover_url}
						<img src={activeGame.cover_url_2x || activeGame.cover_url} alt="" class="mini-blur" />
					{/if}
					<div aria-hidden="true" class="mini-scrim"></div>

					<div class="mini-content">
						<div class="mini-details">
							<span class="status-pill">{activeLog.status}</span>
							<h3>{activeGame.name}</h3>
							<p class="text-xs sm:text-sm text-[var(--mute)]">
								{[activeGame.release_year, ...activeGame.genres.slice(0, 2)].filter(Boolean).join(' · ')}
							</p>

							<div class="mini-checkpoint glass-panel">
								<div class="flex items-center justify-between gap-2 text-xs">
									<span class="font-semibold text-[var(--v)] uppercase tracking-wider">Latest checkpoint</span>
									<span class="inline-flex items-center gap-1 text-[var(--mute)]">
										<Clock size={12} /> {activeLog.updated}
									</span>
								</div>
								<p class="font-semibold text-sm text-[var(--ink)] mt-1">{activeLog.checkpoint}</p>
								<p class="text-xs sm:text-sm text-[var(--mute)] mt-1">{activeLog.note}</p>
							</div>

							<div class="flex flex-wrap gap-2.5 pt-2 text-xs">
								<span class="preview-action primary"><Bookmark size={14} />Log checkpoint</span>
								<span class="preview-action"><AudioLines size={14} />Ask companion</span>
								<span class="preview-action"><Compass size={14} />Discover</span>
							</div>
						</div>

						<div class="mini-poster">
							<GameCover game={activeGame} />
						</div>
					</div>
				</div>
			</div>
		{/if}
	</div>
</section>

<style>
	.hub-preview-band {
		padding-block: clamp(56px, 8vw, 120px);
	}
	.hub-head {
		display: grid;
		grid-template-columns: 1.2fr 0.8fr;
		gap: 2rem;
		align-items: end;
	}
	.section-title {
		font-size: clamp(2rem, 3.8vw, 3.35rem);
		letter-spacing: -0.055em;
		font-weight: 590;
		max-width: 21ch;
	}
	.hub-copy {
		color: var(--mute);
		font-size: 1rem;
		max-width: 42ch;
	}
	.hub-frame {
		border-radius: 16px;
		overflow: hidden;
		background: var(--surface);
	}
	.frame-chrome {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 14px 20px;
		border-bottom: 1px solid var(--line);
		background: var(--surface-elevated);
	}
	.chrome-label {
		font-size: 0.78rem;
		color: var(--mute);
		font-weight: 550;
	}
	.chrome-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chrome-tab {
		padding: 6px 12px;
		border-radius: 999px;
		font-size: 0.78rem;
		font-weight: 550;
		border: 1px solid var(--line);
		color: var(--mute);
		background: var(--surface);
	}
	.chrome-tab:hover {
		color: var(--ink);
		border-color: var(--field);
	}
	.chrome-tab.active {
		background: var(--ink);
		color: var(--bg);
		border-color: var(--ink);
	}
	.mini-hero {
		position: relative;
		isolation: isolate;
		overflow: hidden;
		padding: clamp(24px, 4vw, 48px);
	}
	.mini-ambient {
		position: absolute;
		inset: 0;
		z-index: -3;
	}
	.mini-promo {
		position: absolute;
		right: 0;
		top: 0;
		width: 72%;
		height: 100%;
		object-fit: cover;
		opacity: 0.85;
		z-index: -2;
		-webkit-mask-image: linear-gradient(to right, transparent 0%, rgba(0, 0, 0, 0.55) 18%, black 40%);
		mask-image: linear-gradient(to right, transparent 0%, rgba(0, 0, 0, 0.55) 18%, black 40%);
	}
	.mini-blur {
		position: absolute;
		inset: -14%;
		width: 128%;
		height: 128%;
		object-fit: cover;
		filter: blur(42px);
		opacity: 0.34;
		z-index: -2;
	}
	.mini-scrim {
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(90deg, var(--surface) 0%, var(--glass-bg) 42%, transparent 86%);
	}
	.mini-content {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: clamp(20px, 4vw, 48px);
	}
	.mini-details {
		flex: 1;
		min-width: 0;
		max-width: 580px;
		display: grid;
		gap: 10px;
	}
	.status-pill {
		justify-self: start;
		padding: 3px 10px;
		border-radius: 999px;
		font-size: 0.72rem;
		font-weight: 600;
		background: var(--v-soft);
		color: var(--v);
	}
	.mini-details h3 {
		font-size: clamp(1.7rem, 3.2vw, 2.75rem);
		letter-spacing: -0.05em;
	}
	.mini-checkpoint {
		margin-top: 6px;
		padding: 14px 16px;
		border-radius: 10px;
		border-left: 3px solid var(--signal);
	}
	.preview-action {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 7px 12px;
		border-radius: 8px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--mute);
		font-weight: 550;
	}
	.preview-action.primary {
		background: var(--ink);
		color: var(--bg);
		border-color: var(--ink);
	}
	.mini-poster {
		width: clamp(120px, 14vw, 178px);
		flex: none;
		box-shadow: 0 20px 34px -16px #0007;
	}
	@media (max-width: 820px) {
		.hub-head {
			grid-template-columns: 1fr;
			gap: 1rem;
		}
		.mini-content {
			flex-direction: column-reverse;
			align-items: start;
		}
		.mini-poster {
			width: 112px;
		}
		.mini-promo {
			width: 100%;
			opacity: 0.35;
		}
	}
</style>
