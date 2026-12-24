<script>
	import { Compass, Library } from '@lucide/svelte';
</script>

<svelte:head>
	<title>Overview — Checkpoint AI</title>
</svelte:head>

<div class="space-y-8">
	<section class="space-y-1">
		<h1 class="text-2xl sm:text-3xl font-bold tracking-tight">Overview</h1>
		<p class="text-sm sm:text-base text-[var(--mute)]">
			Your active games and recent checkpoints will appear here once you add titles to your library.
		</p>
	</section>

	<section
		class="border border-[var(--line)] bg-[var(--surface)] p-8 sm:p-12 space-y-5"
	>
		<div class="space-y-2 max-w-lg">
			<p class="font-mono-meta text-xs uppercase tracking-wider text-[var(--v)]">
				Continue Playing
			</p>
			<h2 class="text-xl font-semibold tracking-tight">No active games yet</h2>
			<p class="text-sm text-[var(--mute)] leading-relaxed">
				Start by searching the IGDB catalog in Discover to find games you are currently playing or
				planning to play.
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
</div>
