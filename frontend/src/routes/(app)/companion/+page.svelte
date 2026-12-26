<script>
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		ChevronDown,
		ChevronUp,
		Compass,
		Library,
		MessageSquare,
		SlidersHorizontal
	} from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import { companionStore } from '#lib/stores/companion.svelte.js';
	import { resolveCompanionGame } from '#lib/stores/companionSelection.js';
	import CompanionChat from '#lib/components/companion/CompanionChat.svelte';
	import CompanionContextPanel from '#lib/components/companion/CompanionContextPanel.svelte';

	const requestedGameId = $derived(page.url.searchParams.get('gameId'));

	const selection = $derived(
		resolveCompanionGame(libraryStore.entries, libraryStore.continuePlaying, requestedGameId)
	);

	const selectedGame = $derived(selection.game);
	const activeThread = $derived(selectedGame ? companionStore.getThread(selectedGame.id) : null);
	const latestCheckpoint = $derived(
		selectedGame ? libraryStore.getLatestCheckpoint(selectedGame.id) : null
	);

	let mobileContextOpen = $state(false);

	onMount(() => {
		companionStore.refreshStatus();
	});

	onDestroy(() => {
		companionStore.stopGenerating();
	});

	$effect(() => {
		const activeId = selectedGame?.id ?? null;
		if (
			companionStore.isStreaming &&
			companionStore.streamingGameId !== null &&
			companionStore.streamingGameId !== activeId
		) {
			companionStore.stopGenerating();
		}
	});

	/**
	 * @param {number} gameId
	 */
	function handleSelectGame(gameId) {
		if (companionStore.isStreaming && companionStore.streamingGameId !== gameId) {
			companionStore.stopGenerating();
		}
		companionStore.clearError();
		goto(`/companion?gameId=${gameId}`);
	}
</script>

<svelte:head>
	<title>
		{selectedGame ? `${selectedGame.name} — Companion — Checkpoint AI` : 'Companion — Checkpoint AI'}
	</title>
</svelte:head>

<div class="space-y-6">
	<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--line)]">
		<div class="space-y-1">
			<div class="flex items-center gap-2 font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]">
				<MessageSquare class="w-3.5 h-3.5" />
				<span>Spoiler-Aware Companion</span>
			</div>
			<h1 class="text-2xl sm:text-3xl font-bold tracking-tight">
				{selectedGame ? selectedGame.name : 'AI Companion'}
			</h1>
		</div>
	</section>

	{#if selection.invalidRequestedId}
		<div
			role="status"
			class="flex items-start gap-3 p-3.5 border border-amber-500/40 bg-amber-500/10 text-xs sm:text-sm text-[var(--ink)]"
		>
			<AlertTriangle class="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
			<p class="m-0">
				Game ID <span class="font-mono-meta">{selection.requestedId}</span> was not found in your
				library.{selectedGame ? ` Showing ${selectedGame.name} instead.` : ''}
			</p>
		</div>
	{/if}

	{#if !selectedGame}
		<section class="border border-[var(--line)] bg-[var(--surface)] p-8 sm:p-12 space-y-5">
			<div class="space-y-2 max-w-lg">
				<p class="font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]">
					No Game Selected
				</p>
				<h2 class="text-xl font-semibold tracking-tight">Add a game to start a companion thread</h2>
				<p class="text-sm text-[var(--mute)] leading-relaxed">
					The companion uses your personal library and recorded checkpoints to keep guidance
					grounded and spoiler-aware.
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
	{:else if activeThread}
		<!-- Mobile Contextual Controls Toggle -->
		<div class="lg:hidden space-y-3">
			<button
				type="button"
				aria-expanded={mobileContextOpen}
				aria-controls="mobile-companion-context"
				onclick={() => (mobileContextOpen = !mobileContextOpen)}
				class="w-full flex items-center justify-between gap-3 px-4 py-3 border border-[var(--line)] bg-[var(--surface)] text-left cursor-pointer"
			>
				<span class="flex items-center gap-2 text-xs font-mono-meta uppercase tracking-wider text-[var(--ink)]">
					<SlidersHorizontal class="w-3.5 h-3.5 text-[var(--v)]" />
					<span>Game & Spoiler Controls</span>
					<span class="text-[var(--v)]">({activeThread.spoilerMode})</span>
				</span>
				{#if mobileContextOpen}
					<ChevronUp class="w-4 h-4 text-[var(--mute)]" />
				{:else}
					<ChevronDown class="w-4 h-4 text-[var(--mute)]" />
				{/if}
			</button>

			{#if mobileContextOpen}
				<div id="mobile-companion-context">
					<CompanionContextPanel
						game={selectedGame}
						games={libraryStore.entries}
						{latestCheckpoint}
						thread={activeThread}
						statusInfo={companionStore.statusInfo}
						isStreaming={companionStore.isStreaming}
						onSelectGame={handleSelectGame}
						onUpdatePreferences={(prefs) => companionStore.setPreferences(selectedGame.id, prefs)}
						onClearConversation={() =>
							companionStore.clearConversation(selectedGame.id, { confirm: true })}
					/>
				</div>
			{/if}
		</div>

		<!-- Focused Conversation Workspace + Desktop Context Side Panel -->
		<div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
			<div class="min-w-0">
				<CompanionChat
					game={selectedGame}
					{latestCheckpoint}
					thread={activeThread}
					isStreaming={companionStore.isStreaming}
					streamingGameId={companionStore.streamingGameId}
					streamingContent={companionStore.streamingContent}
					companionError={companionStore.error}
					storageError={libraryStore.storageError}
					statusInfo={companionStore.statusInfo}
					onSend={(text) => companionStore.sendMessage(selectedGame, text)}
					onRetry={() => companionStore.retryLast(selectedGame)}
					onStop={() => companionStore.stopGenerating()}
					onClearError={() => companionStore.clearError()}
				/>
			</div>

			<div class="hidden lg:block">
				<CompanionContextPanel
					game={selectedGame}
					games={libraryStore.entries}
					{latestCheckpoint}
					thread={activeThread}
					statusInfo={companionStore.statusInfo}
					isStreaming={companionStore.isStreaming}
					onSelectGame={handleSelectGame}
					onUpdatePreferences={(prefs) => companionStore.setPreferences(selectedGame.id, prefs)}
					onClearConversation={() =>
						companionStore.clearConversation(selectedGame.id, { confirm: true })}
				/>
			</div>
		</div>
	{/if}
</div>
