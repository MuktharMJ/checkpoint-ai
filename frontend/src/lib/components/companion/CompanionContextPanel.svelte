<script>
	import {
		Bookmark,
		Clock,
		Gamepad2,
		Info,
		Shield,
		ShieldAlert,
		SlidersHorizontal,
		Trash2
	} from '@lucide/svelte';
	import StatusBadge from '#lib/components/app/StatusBadge.svelte';

	/**
	 * @type {{
	 *   game: import('#lib/stores/storageAdapter.js').LibraryEntry,
	 *   games: import('#lib/stores/storageAdapter.js').LibraryEntry[],
	 *   latestCheckpoint: import('#lib/stores/storageAdapter.js').Checkpoint | null,
	 *   thread: import('#lib/stores/storageAdapter.js').ConversationThread,
	 *   statusInfo: Record<string, any> | null,
	 *   isStreaming: boolean,
	 *   onSelectGame: (gameId: number) => void,
	 *   onUpdatePreferences: (prefs: { spoilerMode?: 'strict' | 'standard', hintLevel?: 'nudge' | 'guided' | 'direct' }) => void,
	 *   onClearConversation: () => Promise<any>
	 * }}
	 */
	let {
		game,
		games,
		latestCheckpoint,
		thread,
		statusInfo,
		isStreaming,
		onSelectGame,
		onUpdatePreferences,
		onClearConversation
	} = $props();

	/** @type {HTMLDialogElement | null} */
	let clearDialog = $state(null);
	/** @type {HTMLButtonElement | null} */
	let cancelClearButton = $state(null);

	const instanceId = $props.id();
	const gameSelectId = `${instanceId}-companion-game-select`;
	const checkpointHeadingId = `${instanceId}-context-checkpoint-heading`;
	const spoilerHeadingId = `${instanceId}-spoiler-mode-heading`;
	const hintHeadingId = `${instanceId}-hint-depth-heading`;
	const clearTitleId = `${instanceId}-clear-thread-title`;

	const coverSrc = $derived(game.cover_url_2x || game.cover_url);
	const messageCount = $derived(thread.messages.length);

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
	 * @param {import('#lib/stores/storageAdapter.js').Checkpoint} cp
	 */
	function formatCheckpointLocation(cp) {
		return [cp.chapter, cp.mission, cp.location].filter(Boolean).join(' · ');
	}

	/**
	 * @param {Event} event
	 */
	function handleGameChange(event) {
		const target = /** @type {HTMLSelectElement} */ (event.currentTarget);
		const nextId = Number(target.value);
		if (Number.isInteger(nextId) && nextId > 0) {
			onSelectGame(nextId);
		}
	}

	function openClearConfirmation() {
		if (!clearDialog) return;
		clearDialog.returnValue = '';
		clearDialog.showModal();
		cancelClearButton?.focus();
	}

	async function handleDialogClose() {
		if (!clearDialog) return;
		const choice = clearDialog.returnValue;
		clearDialog.returnValue = '';
		if (choice === 'confirm') {
			await onClearConversation();
		}
	}

	const spoilerOptions = [
		{
			value: /** @type {const} */ ('strict'),
			label: 'Strict',
			detail: 'Buffered & validated before display'
		},
		{
			value: /** @type {const} */ ('standard'),
			label: 'Standard',
			detail: 'Live streaming with spoiler guardrails'
		}
	];

	const hintOptions = [
		{
			value: /** @type {const} */ ('nudge'),
			label: 'Gentle nudge',
			detail: 'Subtle directional cue'
		},
		{
			value: /** @type {const} */ ('guided'),
			label: 'Guided hint',
			detail: 'Step-by-step reasoning'
		},
		{
			value: /** @type {const} */ ('direct'),
			label: 'Direct solution',
			detail: 'Clear, explicit answer'
		}
	];
</script>

<aside aria-label="Game context and companion settings" class="preferences space-y-5">
	<!-- Game Selector -->
	<div class="space-y-2">
		<label for={gameSelectId} class="block text-xs text-[var(--mute)]">
			Active Game
		</label>
		<select
			id={gameSelectId}
			name="companion-game"
			value={String(game.id)}
			onchange={handleGameChange}
			class="w-full px-3 py-2 text-sm bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--v)] cursor-pointer"
		>
			{#each games as entry (entry.id)}
				<option value={String(entry.id)}>
					{entry.name} ({entry.status})
				</option>
			{/each}
		</select>
	</div>

	<!-- Game Metadata Card -->
	<div class="border-t border-[var(--line)] pt-5 flex items-start gap-3.5">
		<div
			class="w-16 shrink-0 aspect-[3/4] bg-[var(--bg)] border border-[var(--line)] overflow-hidden"
		>
			{#if coverSrc}
				<img src={coverSrc} alt={`${game.name} cover artwork`} class="w-full h-full object-cover" />
			{:else}
				<div class="w-full h-full flex items-center justify-center text-[var(--mute)]">
					<Gamepad2 class="w-5 h-5 opacity-60" />
				</div>
			{/if}
		</div>

		<div class="min-w-0 flex-1 space-y-1.5">
			<div class="flex flex-wrap items-center gap-2">
				<StatusBadge status={game.status} />
				{#if game.release_year}
					<span class="text-xs text-[var(--mute)]">{game.release_year}</span>
				{/if}
			</div>
			<h2 class="text-sm font-semibold text-[var(--ink)] leading-snug break-words">
				{game.name}
			</h2>
			{#if game.genres.length > 0}
				<p class="text-xs text-[var(--mute)] truncate">
					{game.genres.slice(0, 2).join(' · ')}
				</p>
			{/if}
		</div>
	</div>

	<!-- Latest Checkpoint Context -->
	<section
		aria-labelledby={checkpointHeadingId}
		class="border-t border-[var(--line)] pt-5 space-y-2.5"
	>
		<div class="flex items-center justify-between gap-2">
			<h3
				id={checkpointHeadingId}
				class="inline-flex items-center gap-1.5 text-xs text-[var(--v)]"
			>
				<Bookmark class="w-3.5 h-3.5" />
				<span>Checkpoint Context</span>
			</h3>
			{#if latestCheckpoint}
				<span class="inline-flex items-center gap-1 text-xs text-[var(--mute)]">
					<Clock class="w-3 h-3" />
					<time datetime={latestCheckpoint.createdAt}>
						{formatTimestamp(latestCheckpoint.createdAt)}
					</time>
				</span>
			{/if}
		</div>

		{#if latestCheckpoint}
			{#if formatCheckpointLocation(latestCheckpoint)}
				<p class="text-sm font-medium text-[var(--ink)] leading-snug break-words">
					{formatCheckpointLocation(latestCheckpoint)}
				</p>
			{/if}
			{#if latestCheckpoint.note}
				<p class="text-xs text-[var(--mute)] leading-relaxed line-clamp-3 break-words">
					{latestCheckpoint.note}
				</p>
			{/if}
		{:else}
			<p class="text-xs text-[var(--mute)] leading-relaxed">
				No checkpoint logged for this title yet. Log one in your
				<a href="/library" class="text-[var(--v)] hover:underline">Library</a>
				or <a href="/dashboard" class="text-[var(--v)] hover:underline">Overview</a> to anchor story boundaries.
			</p>
		{/if}
	</section>

	<!-- Spoiler Protection Controls -->
	<section
		aria-labelledby={spoilerHeadingId}
		class="border-t border-[var(--line)] pt-5 space-y-3"
	>
		<div class="flex items-center justify-between gap-2">
			<h3
				id={spoilerHeadingId}
				class="inline-flex items-center gap-1.5 text-xs text-[var(--ink)]"
			>
				{#if thread.spoilerMode === 'strict'}
					<Shield class="w-3.5 h-3.5 text-[var(--v)]" />
				{:else}
					<ShieldAlert class="w-3.5 h-3.5 text-amber-500" />
				{/if}
				<span>Spoiler Protection</span>
			</h3>
			<span class="text-xs text-[var(--v)]">
				{thread.spoilerMode}
			</span>
		</div>

		<div class="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby={spoilerHeadingId}>
			{#each spoilerOptions as option}
				<button
					type="button"
					role="radio"
					aria-checked={thread.spoilerMode === option.value}
					disabled={isStreaming}
					onclick={() => onUpdatePreferences({ spoilerMode: option.value })}
					class="text-left rounded-lg p-2.5 border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed {thread.spoilerMode ===
					option.value
						? 'border-[var(--v)] bg-[var(--v-soft)] text-[var(--ink)]'
						: 'border-[var(--line)] bg-[var(--bg)] text-[var(--mute)] hover:text-[var(--ink)]'}"
				>
					<div class="text-xs font-semibold">{option.label}</div>
					<div class="text-xs leading-tight mt-0.5">{option.detail}</div>
				</button>
			{/each}
		</div>

		<p class="flex items-start gap-2 text-xs text-[var(--mute)] leading-relaxed m-0">
			<Info class="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--v)]" />
			<span>
				AI spoiler protection is best-effort and not guaranteed. Strict mode buffers and checks the
				full reply before showing it.
			</span>
		</p>
	</section>

	<!-- Hint Depth Controls -->
	<section
		aria-labelledby={hintHeadingId}
		class="border-t border-[var(--line)] pt-5 space-y-2.5"
	>
		<h3 id={hintHeadingId} class="inline-flex items-center gap-1.5 text-xs text-[var(--ink)]">
			<SlidersHorizontal class="w-3.5 h-3.5 text-[var(--v)]" />
			<span>Hint Depth</span>
		</h3>

		<div class="space-y-1.5" role="radiogroup" aria-labelledby={hintHeadingId}>
			{#each hintOptions as option}
				<button
					type="button"
					role="radio"
					aria-checked={thread.hintLevel === option.value}
					disabled={isStreaming}
					onclick={() => onUpdatePreferences({ hintLevel: option.value })}
					class="w-full flex items-center justify-between gap-2 px-3 py-2 border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed {thread.hintLevel ===
					option.value
						? 'border-[var(--v)] bg-[var(--v-soft)] text-[var(--ink)]'
						: 'border-[var(--line)] bg-[var(--bg)] text-[var(--mute)] hover:text-[var(--ink)]'}"
				>
					<span class="text-xs font-semibold">{option.label}</span>
					<span class="text-xs">{option.detail}</span>
				</button>
			{/each}
		</div>
	</section>

	<!-- Provider Status & Thread Actions -->
	<div class="border-t border-[var(--line)] pt-5 space-y-3">
		{#if statusInfo}
			<div class="space-y-1">
				<div class="flex items-center justify-between gap-2 text-xs">
					<span class="text-[var(--mute)]">Model</span>
					<span class={statusInfo.enabled ? 'text-emerald-500' : 'text-amber-500'}>
						{statusInfo.enabled ? 'Ready' : 'Unavailable'}
					</span>
				</div>
				<p class="text-xs text-[var(--ink)] truncate m-0" title={statusInfo.model}>
					{statusInfo.model}
				</p>
			</div>
		{/if}

		<button
			type="button"
			disabled={messageCount === 0}
			onclick={openClearConfirmation}
			class="w-full inline-flex items-center justify-center gap-2 px-3 py-2 border border-[var(--line)] text-xs font-medium text-[var(--mute)] hover:text-rose-500 hover:border-rose-500/50 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
		>
			<Trash2 class="w-3.5 h-3.5" />
			<span>Clear conversation ({messageCount})</span>
		</button>
	</div>
</aside>

<!-- Native Modal Confirmation Dialog (Modern Web Guidance) -->
<dialog
	bind:this={clearDialog}
	onclose={handleDialogClose}
	aria-labelledby={clearTitleId}
	class="companion-dialog m-auto max-w-md w-[calc(100%-2rem)] p-0 border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl"
>
	<div class="p-6 space-y-4">
		<div class="space-y-1.5">
			<h1 id={clearTitleId} class="text-base font-semibold tracking-tight text-[var(--ink)]">
				Clear conversation for {game.name}?
			</h1>
			<p class="text-sm text-[var(--mute)] leading-relaxed">
				This removes all {messageCount}
				{messageCount === 1 ? 'message' : 'messages'} in this game's companion history. Your checkpoints
				and library status will not be affected.
			</p>
		</div>

		<form method="dialog" class="flex items-center justify-end gap-2.5 pt-2">
			<button
				bind:this={cancelClearButton}
				type="submit"
				value="cancel"
				class="px-3.5 py-2 border border-[var(--line)] bg-[var(--bg)] text-xs font-semibold text-[var(--ink)] hover:border-[var(--v)] cursor-pointer"
			>
				Cancel
			</button>
			<button
				type="submit"
				value="confirm"
				class="px-3.5 py-2 bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold cursor-pointer"
			>
				Clear history
			</button>
		</form>
	</div>
</dialog>

<style>
	.companion-dialog:modal {
		overscroll-behavior: contain;
	}
	.companion-dialog::backdrop {
		background: rgba(0, 0, 0, 0.6);
		backdrop-filter: blur(2px);
		overflow: hidden;
		overscroll-behavior: contain;
	}

	.preferences {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.preferences h3,
	.preferences label {
		font-size: 0.91rem;
		font-weight: 580;
		letter-spacing: -0.025em;
	}
	.preferences [role='radio'] {
		border-radius: 7px;
		min-height: 42px;
	}
	.preferences [role='radio'][aria-checked='true'] {
		background: var(--v-soft);
		color: var(--ink);
		border-color: var(--v);
	}
</style>
