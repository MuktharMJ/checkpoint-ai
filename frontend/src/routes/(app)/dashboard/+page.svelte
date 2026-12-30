<script>
	import { ArrowRight, Compass } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import { runWithViewTransition } from '#lib/utils/ambientColor.js';
	import ContinuePlayingHero from '#lib/components/dashboard/ContinuePlayingHero.svelte';
	import CheckpointJourney from '#lib/components/dashboard/CheckpointJourney.svelte';
	import CompanionDrawer from '#lib/components/dashboard/CompanionDrawer.svelte';
	import GameCard from '#lib/components/discover/GameCard.svelte';
	import controller from '#lib/assets/controller.webp';
	import GameDetailPanel from '#lib/components/discover/GameDetailPanel.svelte';

	/** @type {number | null} */
	let selectedId = $state(null);
	/** @type {number | null} */
	let spotlightId = $state(null);
	let focusCheckpoint = $state(false);
	let companionDrawerOpen = $state(false);
	/** @type {import('#lib/stores/storageAdapter.js').LibraryEntry | null} */
	let companionGame = $state(null);

	const activeGames = $derived(libraryStore.continuePlaying);
	const featuredGame = $derived(
		(spotlightId !== null ? activeGames.find((g) => g.id === spotlightId) : null) ??
			activeGames[0] ??
			null
	);
	const otherActiveGames = $derived(
		featuredGame ? activeGames.filter((g) => g.id !== featuredGame.id) : []
	);

	const recentLibrary = $derived(
		libraryStore.entries.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5)
	);
	const totalCheckpoints = $derived(libraryStore.checkpoints.length);

	const selectedGame = $derived(
		selectedId !== null ? (libraryStore.getGame(selectedId) ?? null) : null
	);

	/**
	 * @param {import('#lib/stores/storageAdapter.js').LibraryEntry} game
	 */
	function openGameDetail(game) {
		runWithViewTransition(() => {
			focusCheckpoint = false;
			selectedId = game.id;
		});
	}

	/**
	 * @param {import('#lib/stores/storageAdapter.js').LibraryEntry} game
	 */
	function openLogCheckpoint(game) {
		runWithViewTransition(() => {
			focusCheckpoint = true;
			selectedId = game.id;
		});
	}

	/**
	 * @param {import('#lib/stores/storageAdapter.js').LibraryEntry} game
	 */
	function openCompanionForGame(game) {
		companionGame = game;
		companionDrawerOpen = true;
	}

	/**
	 * @param {import('#lib/stores/storageAdapter.js').LibraryEntry} game
	 */
	function spotlightActiveGame(game) {
		runWithViewTransition(() => {
			spotlightId = game.id;
		});
	}

	function closeDetail() {
		runWithViewTransition(() => {
			selectedId = null;
			showHistory = false;
			focusCheckpoint = false;
		});
	}
	let showHistory = $state(false);
	/** @param {import('#lib/stores/storageAdapter.js').LibraryEntry} game */
	function openHistory(game) {
		showHistory = true;
		openGameDetail(game);
	}
</script>

<svelte:head>
	<title>Overview — Checkpoint AI</title>
</svelte:head>

<div class="space-y-10 sm:space-y-14">
	<header class="page-header">
		<div>
			<h1 class="page-heading">Overview</h1>
		</div>
		{#if libraryStore.counts.all}
			<dl class="stats-strip" aria-label="Library summary">
				<div>
					<dt>Playing</dt>
					<dd>{libraryStore.counts.playing}</dd>
				</div>
				<div>
					<dt>Completed</dt>
					<dd>{libraryStore.counts.completed}</dd>
				</div>
				<div>
					<dt>Backlog</dt>
					<dd>{libraryStore.counts.backlog}</dd>
				</div>
				<div>
					<dt>Checkpoints</dt>
					<dd>{totalCheckpoints}</dd>
				</div>
			</dl>
		{/if}
	</header>
	{#if !libraryStore.counts.all}
		<section class="start">
			<div>
				<h2 class="section-heading">Start with one game.</h2>
				<p>
					Find the game you’re playing and save your first checkpoint. Next time, your notes and
					hints will be right here.
				</p>
				<a class="button" href="/discover"><Compass size={17} />Discover games</a>
			</div>
			<img src={controller} alt="" />
		</section>
	{:else}
		{#if featuredGame}
			<ContinuePlayingHero
				featured={featuredGame}
				others={otherActiveGames}
				onSelectGame={openGameDetail}
				onLogCheckpoint={openLogCheckpoint}
				onAskCompanion={openCompanionForGame}
				onSpotlightGame={spotlightActiveGame}
			/>
			<CheckpointJourney
				game={featuredGame}
				onLogCheckpoint={openLogCheckpoint}
				onViewJourney={openHistory}
				onAskCompanion={openCompanionForGame}
			/>
		{:else}
			<section class="empty">
				<h2 class="section-heading">Ready to play?</h2>
				<p>Set a game to Playing in your library to keep its latest checkpoint here.</p>
				<a class="button" href="/library">Open library <ArrowRight size={17} /></a>
			</section>
		{/if}
		<section class="space-y-6">
			<div class="page-header">
				<h2 class="section-heading">Recently updated</h2>
				<a href="/library" class="flex items-center gap-2 text-sm">
					View all <ArrowRight size={16} />
				</a>
			</div>
			<div class="shelf">
				{#each recentLibrary as game (game.id)}
					<GameCard {game} mode="recent" onSelect={() => openGameDetail(game)} />
				{/each}
			</div>
		</section>

		<section class="discover-bar glass-panel" aria-label="Discover new games">
			<div class="space-y-1">
				<span class="eyebrow">IGDB Catalog</span>
				<h2 class="section-heading">Add your next title</h2>
				<p class="text-sm text-[var(--mute)]">
					Search across platforms, inspect non-spoiler metadata, and start a fresh save log.
				</p>
			</div>
			<a class="button" href="/discover"><Compass size={17} />Explore Discover</a>
		</section>
	{/if}
</div>
<GameDetailPanel
	game={selectedGame}
	loading={false}
	error={null}
	{focusCheckpoint}
	{showHistory}
	onClose={closeDetail}
/>
<CompanionDrawer
	open={companionDrawerOpen}
	game={companionGame ?? featuredGame}
	onClose={() => (companionDrawerOpen = false)}
/>

<style>
	.stats-strip {
		display: flex;
		flex-wrap: wrap;
		gap: 20px;
		padding: 10px 18px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
	}
	.stats-strip div {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.stats-strip dt {
		font-size: 0.78rem;
		color: var(--mute);
	}
	.stats-strip dd {
		font-size: 0.96rem;
		font-weight: 650;
		color: var(--ink);
		margin: 0;
	}
	.discover-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		padding: clamp(20px, 3vw, 32px);
		border-radius: 14px;
	}
	.start {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2rem;
		padding: clamp(26px, 6vw, 100px);
		background: var(--surface-elevated);
		border-radius: 14px;
	}
	.start p {
		margin-block: 16px 28px;
		color: var(--mute);
		max-width: 42ch;
	}
	.start img {
		width: 40%;
		max-width: 430px;
		filter: drop-shadow(0 22px 18px #0003);
	}
	@media (max-width: 720px) {
		.stats-strip {
		display: flex;
		flex-wrap: wrap;
		gap: 20px;
		padding: 10px 18px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
	}
	.stats-strip div {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.stats-strip dt {
		font-size: 0.78rem;
		color: var(--mute);
	}
	.stats-strip dd {
		font-size: 0.96rem;
		font-weight: 650;
		color: var(--ink);
		margin: 0;
	}
	.discover-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
		padding: clamp(20px, 3vw, 32px);
		border-radius: 14px;
	}
	.start {
			flex-direction: column-reverse;
			align-items: start;
		}
		.start img {
			width: 72%;
			margin: auto;
		}
	}
</style>
