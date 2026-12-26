<script>
	import { ArrowRight, Compass, Gamepad2, Library } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import ContinuePlayingHero from '#lib/components/dashboard/ContinuePlayingHero.svelte';
	import StatusBadge from '#lib/components/app/StatusBadge.svelte';
	import GameDetailPanel from '#lib/components/discover/GameDetailPanel.svelte';

	/** @type {number | null} */
	let selectedId = $state(null);
	let focusCheckpoint = $state(false);

	const activeGames = $derived(libraryStore.continuePlaying);
	const featuredGame = $derived(activeGames[0] ?? null);
	const otherActiveGames = $derived(activeGames.slice(1));

	const recentLibrary = $derived(
		libraryStore.entries
			.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
			.slice(0, 5)
	);

	const selectedGame = $derived(
		selectedId !== null ? (libraryStore.getGame(selectedId) ?? null) : null
	);

	/**
	 * @param {import('#lib/stores/storageAdapter.js').LibraryEntry} game
	 */
	function openGameDetail(game) {
		focusCheckpoint = false;
		selectedId = game.id;
	}

	/**
	 * @param {import('#lib/stores/storageAdapter.js').LibraryEntry} game
	 */
	function openLogCheckpoint(game) {
		focusCheckpoint = true;
		selectedId = game.id;
	}

	function closeDetail() {
		selectedId = null;
		focusCheckpoint = false;
	}
</script>

<svelte:head>
	<title>Overview — Checkpoint AI</title>
</svelte:head>

<div class="space-y-10">
	<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--line)]">
		<div class="space-y-1">
			<h1 class="text-2xl sm:text-3xl font-bold tracking-tight">Overview</h1>
			<p class="text-sm sm:text-base text-[var(--mute)]">
				{#if libraryStore.counts.all === 0}
					Your active games and recent collection updates will appear here.
				{:else}
					{libraryStore.counts.playing} playing · {libraryStore.counts.completed} completed ·
					{libraryStore.counts.backlog} backlog
				{/if}
			</p>
		</div>
	</section>

	{#if libraryStore.counts.all === 0}
		<!-- State 1: Completely Empty Library -->
		<section class="border border-[var(--line)] bg-[var(--surface)] p-8 sm:p-12 space-y-5">
			<div class="space-y-2 max-w-lg">
				<p class="font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]">
					Continue Playing
				</p>
				<h2 class="text-xl font-semibold tracking-tight">Your library is empty</h2>
				<p class="text-sm text-[var(--mute)] leading-relaxed">
					Search real IGDB metadata in Discover to add games you are playing or planning to play.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-3">
				<a
					href="/discover"
					class="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline"
				>
					<Compass class="w-4 h-4" />
					<span>Discover games</span>
				</a>
				<a
					href="/library"
					class="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--line)] text-[var(--ink)] hover:border-[var(--v)] text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline"
				>
					<Library class="w-4 h-4" />
					<span>Open library</span>
				</a>
			</div>
		</section>
	{:else}
		<!-- State 2 vs 3/4: No Playing games vs One/Multiple Playing games -->
		{#if featuredGame}
			<ContinuePlayingHero
				featured={featuredGame}
				others={otherActiveGames}
				onSelectGame={openGameDetail}
				onLogCheckpoint={openLogCheckpoint}
			/>
		{:else}
			<section class="border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
				<div class="space-y-1.5 max-w-lg">
					<p class="font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]">
						Continue Playing
					</p>
					<h2 class="text-lg sm:text-xl font-semibold tracking-tight">
						No games currently marked as Playing
					</h2>
					<p class="text-sm text-[var(--mute)]">
						You have {libraryStore.counts.all} {libraryStore.counts.all === 1 ? 'title' : 'titles'} in
						your library. Mark any game as Playing to feature it here.
					</p>
				</div>
				<a
					href="/library"
					class="self-start sm:self-center inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline shrink-0"
				>
					<Library class="w-4 h-4" />
					<span>Open library</span>
				</a>
			</section>
		{/if}

		<!-- Personal Library Recent Shelf -->
		<section aria-labelledby="recent-library-heading" class="space-y-4">
			<div class="flex items-center justify-between gap-4">
				<h2
					id="recent-library-heading"
					class="font-mono-meta text-xs uppercase tracking-wider text-[var(--mute)]"
				>
					Personal Library · Recently Updated
				</h2>
				<a
					href="/library"
					class="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--v)] hover:underline no-underline"
				>
					<span>View Library</span>
					<ArrowRight class="w-3.5 h-3.5" />
				</a>
			</div>

			<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
				{#each recentLibrary as entry (entry.id)}
					<button
						type="button"
						onclick={() => openGameDetail(entry)}
						class="group text-left flex flex-col border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-elevated)] hover:border-[var(--v)]/60 transition-colors cursor-pointer"
					>
						<div class="relative aspect-[3/4] w-full overflow-hidden bg-[var(--bg)] border-b border-[var(--line)]">
							{#if entry.cover_url}
								<img
									src={entry.cover_url}
									srcset={entry.cover_url_2x
										? `${entry.cover_url} 1x, ${entry.cover_url_2x} 2x`
										: undefined}
									alt={`${entry.name} cover artwork`}
									loading="lazy"
									class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
								/>
							{:else}
								<div class="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-[var(--mute)]">
									<Gamepad2 class="w-6 h-6 opacity-60" />
									<span class="font-mono-meta text-[10px] uppercase tracking-wider">No cover</span>
								</div>
							{/if}

							{#if entry.release_year}
								<span
									class="absolute top-2 right-2 px-1.5 py-0.5 bg-[#0b0c11]/80 text-[#ecedf2] font-mono-meta text-[10px]"
								>
									{entry.release_year}
								</span>
							{/if}
						</div>

						<div class="p-3 space-y-2 w-full">
							<h3 class="font-semibold text-sm leading-snug text-[var(--ink)] line-clamp-1 group-hover:text-[var(--v)] transition-colors">
								{entry.name}
							</h3>
							<div>
								<StatusBadge status={entry.status} />
							</div>
						</div>
					</button>
				{/each}
			</div>
		</section>
	{/if}

	<!-- Integrated Discover Entry Point -->
	<section
		aria-labelledby="discover-entry-heading"
		class="border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
	>
		<div class="space-y-1 max-w-xl">
			<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]">
				IGDB Catalog
			</p>
			<h2 id="discover-entry-heading" class="text-base sm:text-lg font-semibold tracking-tight">
				Looking for your next game?
			</h2>
			<p class="text-sm text-[var(--mute)]">
				Search across platforms, inspect non-spoiler metadata, and add titles to your collection.
			</p>
		</div>

		<a
			href="/discover"
			class="self-start sm:self-center inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--line)] text-[var(--ink)] hover:border-[var(--v)] hover:text-[var(--v)] text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline shrink-0"
		>
			<Compass class="w-4 h-4" />
			<span>Explore Discover</span>
		</a>
	</section>
</div>

<GameDetailPanel
	game={selectedGame}
	loading={false}
	error={null}
	{focusCheckpoint}
	onClose={closeDetail}
/>
