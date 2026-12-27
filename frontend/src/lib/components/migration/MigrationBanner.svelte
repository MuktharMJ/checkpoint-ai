<script>
	import { ArrowRight, Database, X } from '@lucide/svelte';

	/**
	 * @type {{
	 *   gameCount: number,
	 *   checkpointCount: number,
	 *   isResumable?: boolean,
	 *   onReview: () => void,
	 *   onDismiss: () => void
	 * }}
	 */
	let { gameCount, checkpointCount, isResumable = false, onReview, onDismiss } = $props();
</script>

<div
	role="region"
	aria-label="Local data migration available"
	class="mb-6 border border-[var(--v)]/40 bg-[var(--surface)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
>
	<div class="flex items-start sm:items-center gap-3 min-w-0">
		<Database class="w-4 h-4 text-[var(--v)] shrink-0 mt-0.5 sm:mt-0" />
		<div class="min-w-0">
			<p class="text-xs sm:text-sm font-medium text-[var(--ink)] m-0">
				{#if isResumable}
					Unfinished local-to-cloud migration detected
				{:else}
					Local library records found on this device
				{/if}
			</p>
			<p class="text-xs text-[var(--mute)] m-0">
				{gameCount} {gameCount === 1 ? 'game' : 'games'} and {checkpointCount}
				{checkpointCount === 1 ? 'checkpoint' : 'checkpoints'} available to review before importing.
			</p>
		</div>
	</div>

	<div class="flex items-center gap-2 shrink-0">
		<button
			type="button"
			onclick={onReview}
			class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
		>
			<span>{isResumable ? 'Resume migration' : 'Review & Import'}</span>
			<ArrowRight class="w-3.5 h-3.5" />
		</button>
		<button
			type="button"
			onclick={onDismiss}
			aria-label="Dismiss migration notice"
			class="p-1.5 border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
		>
			<X class="w-3.5 h-3.5" />
		</button>
	</div>
</div>
