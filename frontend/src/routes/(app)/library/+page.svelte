<script>
	import { Compass, Library } from '@lucide/svelte';
</script>

<svelte:head>
	<title>Library — Checkpoint AI</title>
</svelte:head>

<div class="space-y-8">
	<section class="space-y-1">
		<h1 class="text-2xl sm:text-3xl font-bold tracking-tight">Personal Library</h1>
		<p class="text-sm sm:text-base text-[var(--mute)]">
			Track games across Playing, Completed, Backlog, and Dropped statuses.
		</p>
	</section>

	<section
		class="border border-dashed border-[var(--line)] bg-[var(--surface)]/60 p-10 sm:p-14 text-center space-y-4"
	>
		<div class="mx-auto w-10 h-10 flex items-center justify-center border border-[var(--line)] text-[var(--mute)]">
			<Library class="w-5 h-5" />
		</div>
		<div class="space-y-1.5 max-w-md mx-auto">
			<h2 class="text-base font-semibold">Your library is empty</h2>
			<p class="text-sm text-[var(--mute)]">
				Search real game metadata in Discover to start building your collection.
			</p>
		</div>
		<div>
			<a
				href="/discover"
				class="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors no-underline"
			>
				<Compass class="w-4 h-4" />
				<span>Browse Discover</span>
			</a>
		</div>
	</section>
</div>
