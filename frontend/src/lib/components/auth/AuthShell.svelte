<script>
	import { getContext } from 'svelte';
	import { ArrowLeft, Moon, Sun } from '@lucide/svelte';

	/**
	 * @type {{
	 *   title: string,
	 *   subtitle: string,
	 *   children: import('svelte').Snippet
	 * }}
	 */
	let { title, subtitle, children } = $props();

	const theme = getContext('theme');
</script>

<div class="app-shell-theme font-product min-h-dvh bg-[var(--bg)] text-[var(--ink)] flex flex-col justify-between">
	<header class="px-4 sm:px-8 h-16 flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface)]">
		<a
			href="/"
			class="inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight text-[var(--ink)] hover:text-[var(--v)] transition-colors no-underline"
		>
			<svg width="12" height="18" viewBox="0 0 14 22" aria-hidden="true" class="shrink-0">
				<path d="M1 0H13V22L7 16L1 22Z" fill="var(--v)" />
			</svg>
			<span>Checkpoint AI</span>
		</a>

		<div class="flex items-center gap-3">
			<a
				href="/"
				class="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mute)] hover:text-[var(--ink)] transition-colors no-underline"
			>
				<ArrowLeft class="w-3.5 h-3.5" />
				<span>Home</span>
			</a>

			<button
				type="button"
				onclick={theme.toggle}
				aria-label={theme.current === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
				class="p-2 border border-[var(--line)] text-[var(--mute)] hover:text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
			>
				{#if theme.current === 'dark'}
					<Sun class="w-4 h-4" />
				{:else}
					<Moon class="w-4 h-4" />
				{/if}
			</button>
		</div>
	</header>

	<main class="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
		<section
			aria-labelledby="auth-heading"
			class="w-full max-w-[420px] border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 space-y-6"
		>
			<div class="space-y-1.5">
				<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--v)] m-0">
					Checkpoint Account
				</p>
				<h1 id="auth-heading" class="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink)] m-0">
					{title}
				</h1>
				<p class="text-sm text-[var(--mute)] leading-relaxed m-0">
					{subtitle}
				</p>
			</div>

			{@render children()}
		</section>
	</main>

	<footer class="px-4 sm:px-8 py-4 border-t border-[var(--line)] text-center text-xs text-[var(--mute)] font-mono-meta">
		Never lose your place.
	</footer>
</div>
