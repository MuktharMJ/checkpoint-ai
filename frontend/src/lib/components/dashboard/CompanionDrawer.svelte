<script>
	import { onMount } from 'svelte';
	import { modal } from '#lib/utils/modal.js';
	import { ArrowUpRight, Bookmark, Lock, Send, Shield, Sparkles, Square, X } from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import { companionStore } from '#lib/stores/companion.svelte.js';
	import { buildSuggestedPrompts } from '#lib/stores/companionContext.js';
	import SafeMarkdown from '#lib/components/companion/SafeMarkdown.svelte';

	/**
	 * @type {{
	 *   open: boolean,
	 *   game: import('#lib/stores/storageAdapter.js').LibraryEntry | null,
	 *   onClose: () => void
	 * }}
	 */
	let { open, game, onClose } = $props();

	const unavailable = $derived(companionStore.statusInfo?.enabled === false);
	let draft = $state('');
	/** @type {import('#lib/stores/storageAdapter.js').HintLevel[]} */
	const HINT_LEVELS = ['nudge', 'guided', 'direct'];

	const thread = $derived(game ? companionStore.getThread(game.id) : null);
	const latestCheckpoint = $derived(game ? libraryStore.getLatestCheckpoint(game.id) : null);
	const suggestions = $derived(game ? buildSuggestedPrompts(game, latestCheckpoint) : []);
	const isStreamingThisGame = $derived(
		Boolean(game && companionStore.isStreaming && companionStore.streamingGameId === game.id)
	);

	onMount(() => {
		companionStore.refreshStatus();
	});

	$effect(() => {
		if (!open) return;
		const prev = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		return () => {
			document.documentElement.style.overflow = prev;
		};
	});
	/**
	 * @param {SubmitEvent} event
	 */
	async function handleSubmit(event) {
		event.preventDefault();
		if (unavailable || !game || !draft.trim() || isStreamingThisGame) return;
		const text = draft;
		draft = '';
		await companionStore.sendMessage(game, text);
	}

	/**
	 * @param {string} promptText
	 */
	async function handleQuickPrompt(promptText) {
		if (unavailable || !game || isStreamingThisGame) return;
		await companionStore.sendMessage(game, promptText);
	}
</script>

{#if open && game && thread}
	<dialog
		{@attach modal}
		oncancel={onClose}
		class="drawer"
		aria-labelledby="contextual-companion-title"
	>
		<button
			type="button"
			aria-label="Close companion backdrop"
			tabindex="-1"
			onclick={onClose}
			class="flex-1 cursor-default"
		></button>

		<div
			class="w-full max-w-[460px] h-dvh glass-panel bg-[var(--glass-bg-strong)] border-l border-[var(--glass-border)] flex flex-col shadow-2xl"
		>
			<!-- Drawer Header -->
			<header
				class="px-5 py-4 border-b border-[var(--line)] flex items-start justify-between gap-3"
			>
				<div class="min-w-0 space-y-1">
					<div class="flex items-center gap-2 text-xs text-[var(--v)]">
						<Shield class="w-3.5 h-3.5 shrink-0" />
						<span>Companion</span>
					</div>
					<h2
						id="contextual-companion-title"
						class="text-xl font-medium text-[var(--ink)] truncate"
					>
						{game.name}
					</h2>
					{#if latestCheckpoint}
						<p class="flex items-center gap-1.5 text-xs text-[var(--mute)] truncate">
							<Bookmark class="w-3 h-3 text-[var(--v)] shrink-0" />
							<span class="truncate">
								{[latestCheckpoint.chapter, latestCheckpoint.mission, latestCheckpoint.location]
									.filter(Boolean)
									.join(' · ') || 'Saved Checkpoint'}
							</span>
						</p>
					{/if}
				</div>

				<div class="flex items-center gap-1.5 shrink-0">
					<a
						href={`/companion?gameId=${game.id}`}
						onclick={onClose}
						title="Open full companion workspace"
						class="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] hover:border-[var(--v)] transition-colors no-underline"
					>
						<span>Expand</span>
						<ArrowUpRight class="w-3 h-3" />
					</a>
					<button
						type="button"
						onclick={onClose}
						aria-label="Close companion drawer"
						class="p-1.5 rounded-md border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
					>
						<X class="w-4 h-4" />
					</button>
				</div>
			</header>

			<!-- Spoiler & Hint Controls -->
			<div
				class="px-5 py-2.5 border-b border-[var(--line)]/70 flex flex-wrap items-center justify-between gap-2 text-xs"
			>
				<div class="flex items-center gap-1">
					<Lock class="w-3 h-3 text-[var(--v)]" />
					<button
						type="button"
						aria-pressed={thread.spoilerMode === 'strict'}
						disabled={isStreamingThisGame}
						onclick={() => companionStore.setPreferences(game.id, { spoilerMode: 'strict' })}
						class="px-2 py-2 rounded transition-colors cursor-pointer {thread.spoilerMode ===
						'strict'
							? 'bg-[var(--v-soft)] text-[var(--v)] font-semibold'
							: 'text-[var(--mute)] hover:text-[var(--ink)]'}"
					>
						Strict
					</button>
					<button
						type="button"
						aria-pressed={thread.spoilerMode === 'standard'}
						disabled={isStreamingThisGame}
						onclick={() => companionStore.setPreferences(game.id, { spoilerMode: 'standard' })}
						class="px-2 py-2 rounded transition-colors cursor-pointer {thread.spoilerMode ===
						'standard'
							? 'bg-[var(--v-soft)] text-[var(--v)] font-semibold'
							: 'text-[var(--mute)] hover:text-[var(--ink)]'}"
					>
						Standard
					</button>
				</div>

				<div class="flex items-center gap-1">
					{#each HINT_LEVELS as level}
						<button
							type="button"
							aria-pressed={thread.hintLevel === level}
							disabled={isStreamingThisGame}
							onclick={() => companionStore.setPreferences(game.id, { hintLevel: level })}
							class="px-2 py-2 rounded capitalize transition-colors cursor-pointer {thread.hintLevel ===
							level
								? 'bg-[var(--v-soft)] text-[var(--v)] font-semibold'
								: 'text-[var(--mute)] hover:text-[var(--ink)]'}"
						>
							{level}
						</button>
					{/each}
				</div>
			</div>

			<!-- Conversation Feed (strictly isolated to game.id) -->
			<div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
				{#if thread.messages.length === 0 && !isStreamingThisGame}
					<div class="py-6 space-y-4">
						<div class="space-y-1.5">
							<p class="text-sm font-medium text-[var(--ink)]">
								Ask anything up to your checkpoint in {game.name}.
							</p>
							<p class="text-xs text-[var(--mute)] leading-relaxed">
								Your latest checkpoint guides the answer. Spoiler checks can still miss details.
							</p>
						</div>

						{#if suggestions.length > 0}
							<div class="space-y-2">
								<p class="text-xs text-[var(--mute)]">Suggested Prompts</p>
								<div class="flex flex-col gap-2">
									{#each suggestions.slice(0, 3) as suggestion}
										<button
											type="button"
											disabled={unavailable}
											onclick={() => handleQuickPrompt(suggestion.prompt)}
											class="text-left px-3 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)]/60 hover:border-[var(--v)] text-xs text-[var(--ink)] transition-colors cursor-pointer"
										>
											{suggestion.label}
										</button>
									{/each}
								</div>
							</div>
						{/if}
					</div>
				{:else}
					{#each thread.messages as msg (msg.id)}
						{#if msg.role === 'user'}
							<div class="flex justify-end">
								<div
									class="max-w-[85%] rounded-xl px-3.5 py-2.5 bg-[var(--v-soft)] border border-[var(--v)]/30 text-xs sm:text-sm text-[var(--ink)]"
								>
									{msg.content}
								</div>
							</div>
						{:else}
							<article
								class="rounded-xl border border-[var(--line)] bg-[var(--surface)]/75 p-3.5 space-y-2.5"
							>
								<div class="flex flex-wrap items-center gap-1.5 text-xs">
									<span class="text-[var(--v)]">Companion</span>
									{#if msg.groundingStatus === 'grounded'}
										<span
											title="Curated reference excerpts were retrieved for context; individual generated claims are not independently verified."
											class="px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
										>
											Sources Retrieved
										</span>
									{:else if msg.groundingStatus}
										<span
											class="px-1.5 py-0.5 rounded border border-[var(--line)] text-[var(--mute)]"
										>
											General Knowledge
										</span>
									{/if}
								</div>

								<div class="text-xs sm:text-sm">
									<SafeMarkdown content={msg.content} />
								</div>

								{#if (msg.citations?.length ?? 0) > 0}
									<div class="pt-2 border-t border-[var(--line)]/60 flex flex-wrap gap-1.5">
										{#each msg.citations ?? [] as cite (cite.chunk_id)}
											<span
												class="text-xs px-2 py-2 rounded border border-[var(--line)] bg-[var(--bg)]/60 text-[var(--mute)]"
											>
												{cite.section_title || cite.title} ({cite.license})
											</span>
										{/each}
									</div>
								{/if}
							</article>
						{/if}
					{/each}

					{#if isStreamingThisGame}
						<article
							class="rounded-xl border border-[var(--v)]/40 bg-[var(--surface)]/75 p-3.5 space-y-2"
						>
							<div class="flex items-center gap-2 text-xs text-[var(--v)]">
								<Sparkles class="w-3.5 h-3.5" />
								<span>
									{thread.spoilerMode === 'strict' ? 'Checking Spoiler Boundaries' : 'Streaming'}
								</span>
							</div>
							{#if thread.spoilerMode !== 'strict' && companionStore.streamingContent}
								<div class="text-xs sm:text-sm">
									<SafeMarkdown content={companionStore.streamingContent} />
								</div>
							{/if}
						</article>
					{/if}
				{/if}

				{#if companionStore.error}
					<div
						class="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-400"
					>
						{companionStore.error}
					</div>
				{/if}
			</div>

			{#if unavailable}<p role="status" class="p-4 text-sm text-[var(--mute)]">
					The companion is unavailable.
				</p>{/if}
			<form onsubmit={handleSubmit} class="p-4 border-t border-[var(--line)] space-y-2">
				<div class="flex items-end gap-2">
					<label for="drawer-companion-input" class="sr-only">Ask Companion</label>
					<textarea
						id="drawer-companion-input"
						rows="2"
						bind:value={draft}
						disabled={unavailable || isStreamingThisGame}
						placeholder={`Ask about ${game.name}...`}
						onkeydown={(e) => {
							if (e.key === 'Enter' && !e.shiftKey) {
								e.preventDefault();
								handleSubmit(/** @type {any} */ (e));
							}
						}}
						class="flex-1 resize-none rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--mute)] focus:outline-none focus:border-[var(--v)]"
					></textarea>

					{#if isStreamingThisGame}
						<button
							type="button"
							onclick={() => companionStore.stopGenerating()}
							aria-label="Stop generating"
							class="p-2.5 rounded-lg border border-rose-500/50 text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
						>
							<Square class="w-4 h-4" />
						</button>
					{:else}
						<button
							type="submit"
							disabled={unavailable || !draft.trim()}
							aria-label="Send message"
							class="p-2.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white disabled:opacity-40 transition-colors cursor-pointer shrink-0"
						>
							<Send class="w-4 h-4" />
						</button>
					{/if}
				</div>
			</form>
		</div>
	</dialog>
{/if}
