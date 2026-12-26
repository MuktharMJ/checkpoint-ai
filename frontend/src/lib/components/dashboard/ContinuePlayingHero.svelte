<script>
	import { ArrowRight, Bookmark, Calendar, Clock, Gamepad2, MessageSquare } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import StatusBadge from '#lib/components/app/StatusBadge.svelte';

	/**
	 * @type {{
	 *   featured: import('#lib/stores/storageAdapter.js').LibraryEntry,
	 *   others?: import('#lib/stores/storageAdapter.js').LibraryEntry[],
	 *   onSelectGame: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void,
	 *   onLogCheckpoint?: (game: import('#lib/stores/storageAdapter.js').LibraryEntry) => void
	 * }}
	 */
	let { featured, others = [], onSelectGame, onLogCheckpoint } = $props();

	const heroArt = $derived(featured.cover_url_2x || featured.cover_url);
	const latestCheckpoint = $derived(libraryStore.getLatestCheckpoint(featured.id));

	const dateFormatter = new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	/**
	 * @param {string} iso
	 */
	function formatTimestamp(iso) {
		try {
			return dateFormatter.format(new Date(iso));
		} catch {
			return iso;
		}
	}

	/**
	 * Build a concise, ordered save-state location line from available checkpoint fields.
	 * @param {import('#lib/stores/storageAdapter.js').Checkpoint} cp
	 */
	function formatCheckpointLocation(cp) {
		return [cp.chapter, cp.mission, cp.location].filter(Boolean).join(' · ');
	}

	/**
	 * Return a single-line checkpoint summary for secondary active games.
	 * @param {number} gameId
	 * @returns {string | null}
	 */
	function getSecondaryCheckpointLabel(gameId) {
		const cp = libraryStore.getLatestCheckpoint(gameId);
		if (!cp) return null;
		return cp.chapter || cp.mission || cp.location || cp.note;
	}
</script>

<section aria-labelledby="continue-playing-heading" class="space-y-4">
	<div class="flex items-center justify-between gap-4">
		<h2
			id="continue-playing-heading"
			class="font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]"
		>
			Continue Playing
		</h2>
		<a
			href="/library"
			class="inline-flex items-center gap-1 text-xs font-mono-meta text-[var(--mute)] hover:text-[var(--ink)] transition-colors no-underline"
		>
			<span>Manage in Library</span>
			<ArrowRight class="w-3.5 h-3.5" />
		</a>
	</div>

	<!-- Concept A: Cinematic Save-Game Hero -->
	<article
		class="relative overflow-hidden border border-[var(--line)] bg-[#0c0d10] text-[#ecedf2] min-h-[300px] sm:min-h-[340px] flex items-center"
	>
		{#if heroArt}
			<img
				src={heroArt}
				alt=""
				aria-hidden="true"
				class="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-35 pointer-events-none select-none"
			/>
		{/if}

		<!-- Tasteful gradient overlay for text readability -->
		<div
			aria-hidden="true"
			class="absolute inset-0 bg-gradient-to-r from-[#0c0d10] via-[#0c0d10]/88 to-[#0c0d10]/55"
		></div>

		<div
			class="relative z-10 w-full p-6 sm:p-8 lg:p-10 flex flex-col-reverse md:flex-row md:items-center justify-between gap-6 lg:gap-10"
		>
			<div class="space-y-4 max-w-xl min-w-0">
				<div class="flex flex-wrap items-center gap-2.5">
					<StatusBadge status={featured.status} />
					{#if featured.release_year}
						<span class="inline-flex items-center gap-1.5 font-mono-meta text-xs text-[#9a9eae]">
							<Calendar class="w-3.5 h-3.5" />
							<span>{featured.release_year}</span>
						</span>
					{/if}
				</div>

				<div class="space-y-1.5">
					<h3 class="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight">
						{featured.name}
					</h3>

					{#if featured.genres.length > 0 || featured.platforms.length > 0}
						<p class="text-xs sm:text-sm font-mono-meta text-[#a6abb8]">
							{[
								featured.genres.slice(0, 2).join(' · '),
								featured.platforms
									.slice(0, 3)
									.map((p) => p.abbreviation || p.name)
									.join(' / ')
							]
								.filter(Boolean)
								.join('  —  ')}
						</p>
					{/if}
				</div>

				<!-- Latest Checkpoint Save-State Readout -->
				<div class="border-l-2 border-[var(--v)] pl-3.5 py-0.5 space-y-1">
					{#if latestCheckpoint}
						<div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono-meta text-[11px] text-[#9a9eae]">
							<span class="uppercase tracking-wider text-[#b7c7eb]">Last Checkpoint</span>
							<span aria-hidden="true">·</span>
							<span class="inline-flex items-center gap-1">
								<Clock class="w-3 h-3" />
								<time datetime={latestCheckpoint.createdAt}>
									{formatTimestamp(latestCheckpoint.createdAt)}
								</time>
							</span>
						</div>

						{#if formatCheckpointLocation(latestCheckpoint)}
							<p class="text-sm sm:text-[15px] font-medium text-white leading-snug">
								{formatCheckpointLocation(latestCheckpoint)}
							</p>
						{/if}

						{#if latestCheckpoint.note}
							<p class="text-xs sm:text-sm text-[#c4c8d4] leading-relaxed line-clamp-2 break-words">
								{latestCheckpoint.note}
							</p>
						{/if}
					{:else}
						<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[#9a9eae]">
							No checkpoint logged yet
						</p>
						<p class="text-xs sm:text-sm text-[#b3b8c5]">
							Record your current chapter, mission, or location so you never lose your place.
						</p>
					{/if}
				</div>

				<div class="pt-1 flex flex-wrap items-center gap-3">
					<button
						type="button"
						onclick={() => (onLogCheckpoint ? onLogCheckpoint(featured) : onSelectGame(featured))}
						class="inline-flex items-center gap-2 px-4 py-2.5 bg-white text-[#0c0d10] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors cursor-pointer"
					>
						<Bookmark class="w-3.5 h-3.5" />
						<span>Log Checkpoint</span>
					</button>

					<a
						href={`/companion?gameId=${featured.id}`}
						class="inline-flex items-center gap-2 px-4 py-2.5 border border-white/25 bg-white/10 text-white hover:bg-[var(--v)] hover:border-[var(--v)] text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline"
					>
						<MessageSquare class="w-3.5 h-3.5" />
						<span>Ask Companion</span>
					</a>

					<button
						type="button"
						onclick={() => onSelectGame(featured)}
						class="inline-flex items-center gap-2 px-4 py-2.5 border border-white/25 text-white hover:border-white/60 text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors cursor-pointer"
					>
						<span>View Game</span>
						<ArrowRight class="w-3.5 h-3.5" />
					</button>
				</div>
			</div>

			<!-- Crisp 3:4 Cover Artwork -->
			<button
				type="button"
				onclick={() => onSelectGame(featured)}
				aria-label={`View details for ${featured.name}`}
				class="self-start md:self-center w-32 sm:w-40 lg:w-44 shrink-0 aspect-[3/4] border border-white/15 bg-[#13151b] overflow-hidden shadow-2xl cursor-pointer group focus-visible:outline-2 focus-visible:outline-[var(--v)]"
			>
				{#if heroArt}
					<img
						src={heroArt}
						alt={`${featured.name} cover artwork`}
						class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
					/>
				{:else}
					<div class="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-[#8e93a2]">
						<Gamepad2 class="w-7 h-7 opacity-60" />
						<span class="font-mono-meta text-[11px] uppercase tracking-wider">No cover</span>
					</div>
				{/if}
			</button>
		</div>
	</article>

	<!-- Secondary Active Games Strip (only when > 1 Playing game) -->
	{#if others.length > 0}
		<div class="space-y-2.5 pt-1">
			<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]">
				Also Playing ({others.length})
			</p>
			<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
				{#each others as game (game.id)}
					<button
						type="button"
						onclick={() => onSelectGame(game)}
						class="group text-left flex items-center gap-3.5 p-3 border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-elevated)] hover:border-[var(--v)]/60 transition-colors cursor-pointer"
					>
						<div class="w-12 shrink-0 aspect-[3/4] bg-[var(--bg)] border border-[var(--line)] overflow-hidden">
							{#if game.cover_url}
								<img
									src={game.cover_url}
									alt={`${game.name} cover artwork`}
									loading="lazy"
									class="w-full h-full object-cover"
								/>
							{:else}
								<div class="w-full h-full flex items-center justify-center text-[var(--mute)]">
									<Gamepad2 class="w-4 h-4 opacity-60" />
								</div>
							{/if}
						</div>

						<div class="min-w-0 flex-1 space-y-1">
							<h4 class="font-semibold text-sm text-[var(--ink)] truncate group-hover:text-[var(--v)] transition-colors">
								{game.name}
							</h4>
							{#if getSecondaryCheckpointLabel(game.id)}
								<p class="flex items-center gap-1.5 text-xs text-[var(--mute)] truncate">
									<Bookmark class="w-3 h-3 shrink-0 text-[var(--v)]" />
									<span class="truncate">{getSecondaryCheckpointLabel(game.id)}</span>
								</p>
							{:else}
								<div class="flex items-center gap-2 text-xs text-[var(--mute)]">
									{#if game.release_year}
										<span class="font-mono-meta text-[11px]">{game.release_year}</span>
									{/if}
									{#if game.genres.length > 0}
										<span class="truncate">{game.genres[0]}</span>
									{/if}
								</div>
							{/if}
						</div>
					</button>
				{/each}
			</div>
		</div>
	{/if}
</section>
