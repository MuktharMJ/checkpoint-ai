<script>
	import { AlertTriangle, CheckCircle2, Database, ShieldCheck, X } from '@lucide/svelte';

	/**
	 * @type {{
	 *   open: boolean,
	 *   bundle: Awaited<ReturnType<typeof import('#lib/migration/localMigration.js').detectLocalMigrationBundle>> | null,
	 *   preview: ReturnType<typeof import('#lib/migration/localMigration.js').buildMigrationPreview> | null,
	 *   strategy: 'keep_cloud' | 'replace_local',
	 *   running: boolean,
	 *   progress: { completed: number, total: number, label: string } | null,
	 *   result: { ok: boolean, status?: string, summary?: { imported: number, skipped: number, conflicted: number, failed: number }, mismatches?: string[], error?: string | null } | null,
	 *   pendingSyncCount: number,
	 *   onStrategyChange: (strategy: 'keep_cloud' | 'replace_local') => void,
	 *   onStart: (confirmReplace: boolean) => Promise<void>,
	 *   onClose: () => void
	 * }}
	 */
	let {
		open,
		bundle,
		preview,
		strategy,
		running,
		progress,
		result,
		pendingSyncCount,
		onStrategyChange,
		onStart,
		onClose
	} = $props();

	/** @type {HTMLDialogElement | null} */
	let dialogEl = $state(null);
	let confirmReplaceChecked = $state(false);

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			confirmReplaceChecked = false;
			dialogEl.showModal();
		} else if (!open && dialogEl.open) {
			dialogEl.close();
		}
	});

	function handleDialogCancel(/** @type {Event} */ e) {
		if (running) {
			e.preventDefault();
			return;
		}
		onClose();
	}
</script>

<dialog
	bind:this={dialogEl}
	oncancel={handleDialogCancel}
	aria-labelledby="migration-dialog-title"
	class="migration-dialog m-auto max-w-lg w-[calc(100%-2rem)] p-0 border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl"
>
	<div class="p-6 space-y-5">
		<div class="flex items-start justify-between gap-4 pb-3 border-b border-[var(--line)]">
			<div class="space-y-1">
				<div class="flex items-center gap-2 font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)]">
					<Database class="w-3.5 h-3.5" />
					<span>Cloud Migration Preview</span>
				</div>
				<h1 id="migration-dialog-title" class="text-lg font-semibold tracking-tight m-0">
					Import local Checkpoint records
				</h1>
			</div>
			{#if !running}
				<button
					type="button"
					onclick={onClose}
					aria-label="Close migration dialog"
					class="p-1.5 border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
				>
					<X class="w-4 h-4" />
				</button>
			{/if}
		</div>

		{#if pendingSyncCount > 0}
			<div
				role="alert"
				class="flex items-start gap-2.5 p-3 border border-amber-500/40 bg-amber-500/10 text-xs"
			>
				<AlertTriangle class="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
				<span>
					There are {pendingSyncCount} pending cloud sync operations. Resolve or retry pending sync
					before starting migration.
				</span>
			</div>
		{/if}

		{#if preview && bundle}
			<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
				<div class="p-3 border border-[var(--line)] bg-[var(--bg)]">
					<div class="font-mono-meta text-[10px] uppercase text-[var(--mute)]">Games</div>
					<div class="text-base font-semibold">{preview.counts.games}</div>
				</div>
				<div class="p-3 border border-[var(--line)] bg-[var(--bg)]">
					<div class="font-mono-meta text-[10px] uppercase text-[var(--mute)]">Checkpoints</div>
					<div class="text-base font-semibold">{preview.counts.checkpoints}</div>
				</div>
				<div class="p-3 border border-[var(--line)] bg-[var(--bg)]">
					<div class="font-mono-meta text-[10px] uppercase text-[var(--mute)]">Messages</div>
					<div class="text-base font-semibold">{preview.counts.messages}</div>
				</div>
				<div class="p-3 border border-[var(--line)] bg-[var(--bg)]">
					<div class="font-mono-meta text-[10px] uppercase text-[var(--mute)]">Conflicts</div>
					<div class="text-base font-semibold {preview.counts.conflictCount > 0 ? 'text-amber-500' : ''}">
						{preview.counts.conflictCount}
					</div>
				</div>
			</div>

			<div class="text-xs text-[var(--mute)] space-y-1">
				<p class="m-0">
					Sources detected: <span class="font-mono-meta text-[var(--ink)]">{bundle.sources.join(', ')}</span>
				</p>
				<p class="m-0">
					To import: <strong class="text-[var(--ink)]">{preview.counts.importCount}</strong> · Already
					synced: <strong class="text-[var(--ink)]">{preview.counts.skipCount}</strong>
					{#if preview.counts.skippedMalformed > 0}
						· Skipped malformed: <strong class="text-amber-500">{preview.counts.skippedMalformed}</strong>
					{/if}
				</p>
			</div>

			{#if preview.counts.conflictCount > 0 && !result?.ok}
				<div class="space-y-2.5 p-3.5 border border-[var(--line)] bg-[var(--bg)]">
					<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--ink)] m-0">
						Conflict Resolution ({preview.counts.conflictCount})
					</p>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
						<button
							type="button"
							disabled={running}
							onclick={() => {
								confirmReplaceChecked = false;
								onStrategyChange('keep_cloud');
							}}
							class="text-left p-2.5 border text-xs cursor-pointer {strategy === 'keep_cloud'
								? 'border-[var(--v)] bg-[var(--v-soft)] text-[var(--ink)]'
								: 'border-[var(--line)] text-[var(--mute)]'}"
						>
							<div class="font-semibold">Keep cloud records</div>
							<div class="text-[11px] opacity-85">Recommended. Never overwrites cloud data.</div>
						</button>
						<button
							type="button"
							disabled={running}
							onclick={() => onStrategyChange('replace_local')}
							class="text-left p-2.5 border text-xs cursor-pointer {strategy === 'replace_local'
								? 'border-amber-500 bg-amber-500/10 text-[var(--ink)]'
								: 'border-[var(--line)] text-[var(--mute)]'}"
						>
							<div class="font-semibold">Replace with local</div>
							<div class="text-[11px] opacity-85">Overwrites matching cloud fields safely.</div>
						</button>
					</div>

					{#if strategy === 'replace_local'}
						<label class="flex items-start gap-2 text-xs text-[var(--ink)] pt-1 cursor-pointer">
							<input
								type="checkbox"
								bind:checked={confirmReplaceChecked}
								disabled={running}
								class="mt-0.5"
							/>
							<span>
								I confirm replacing existing cloud records where local conflicts exist (checked
								atomically against concurrent edits).
							</span>
						</label>
					{/if}
				</div>
			{/if}
		{/if}

		{#if running && progress}
			<div class="space-y-2 p-3 border border-[var(--v)]/40 bg-[var(--bg)] text-xs">
				<div class="flex items-center justify-between font-mono-meta">
					<span>{progress.label}</span>
					<span>{progress.completed}/{progress.total}</span>
				</div>
				<div class="h-1.5 w-full bg-[var(--line)] overflow-hidden">
					<div
						class="h-full bg-[var(--v)] transition-all"
						style="width: {progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 100}%"
					></div>
				</div>
			</div>
		{/if}

		{#if result}
			{#if result.ok}
				<div
					role="status"
					class="flex items-start gap-2.5 p-3.5 border border-emerald-500/40 bg-emerald-500/10 text-xs space-y-1"
				>
					<CheckCircle2 class="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
					<div>
						<p class="font-semibold m-0">Migration verified in PostgreSQL</p>
						<p class="text-[var(--mute)] m-0">
							Imported: {result.summary?.imported ?? 0} · Skipped: {result.summary?.skipped ?? 0} ·
							Preserved cloud conflicts: {result.summary?.conflicted ?? 0}. Your original local
							data remains untouched.
						</p>
					</div>
				</div>
			{:else}
				<div
					role="alert"
					class="flex items-start gap-2.5 p-3.5 border border-rose-500/40 bg-rose-500/10 text-xs"
				>
					<AlertTriangle class="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
					<div class="space-y-1">
						<p class="font-semibold m-0">Migration paused with errors</p>
						<p class="m-0 text-[var(--mute)]">{result.error}</p>
						{#if result.summary}
							<p class="m-0 font-mono-meta text-[11px]">
								Imported: {result.summary.imported} · Failed: {result.summary.failed}
							</p>
						{/if}
					</div>
				</div>
			{/if}
		{/if}

		<p class="flex items-start gap-2 text-[11px] text-[var(--mute)] m-0">
			<ShieldCheck class="w-3.5 h-3.5 text-[var(--v)] shrink-0 mt-0.5" />
			<span>
				Original local records (`v1`, `v2`, `v3`) and backups are preserved untouched on this device.
			</span>
		</p>

		<div class="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--line)]">
			{#if result?.ok}
				<button
					type="button"
					onclick={onClose}
					class="px-4 py-2 bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold uppercase tracking-wider cursor-pointer"
				>
					Done
				</button>
			{:else}
				<button
					type="button"
					disabled={running}
					onclick={onClose}
					class="px-3.5 py-2 border border-[var(--line)] bg-[var(--bg)] text-xs font-semibold uppercase tracking-wider text-[var(--ink)] hover:border-[var(--v)] cursor-pointer disabled:opacity-50"
				>
					Cancel
				</button>
				<button
					type="button"
					disabled={running ||
						pendingSyncCount > 0 ||
						(strategy === 'replace_local' && !confirmReplaceChecked)}
					onclick={() => onStart(strategy === 'replace_local' ? confirmReplaceChecked : true)}
					class="px-4 py-2 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
				>
					{running ? 'Importing...' : result && !result.ok ? 'Resume import' : 'Import to cloud'}
				</button>
			{/if}
		</div>
	</div>
</dialog>

<style>
	.migration-dialog:modal {
		overscroll-behavior: contain;
	}
	.migration-dialog::backdrop {
		background: rgba(0, 0, 0, 0.6);
		backdrop-filter: blur(2px);
		overflow: hidden;
		overscroll-behavior: contain;
	}
</style>
