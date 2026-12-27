<script>
	import { getContext } from 'svelte';
	import { page } from '$app/state';

	const theme = getContext('theme');

	const navLinks = [
		{ id: 'spoilers', label: 'Spoiler shield' },
		{ id: 'journey', label: 'Journey' },
		{ id: 'discover', label: 'Discover' }
	];

	/**
	 * Smoothly scroll to a section by ID.
	 * @param {MouseEvent} event
	 * @param {string} id
	 */
	function scrollToSection(event, id) {
		event.preventDefault();
		const target = document.getElementById(id);
		if (target) {
			target.scrollIntoView();
		}
	}
</script>

<header
	class="flex items-center justify-between gap-4 px-6 py-5 sm:px-10 lg:px-[8vw] border-b border-[var(--line)]/60"
>
	<a
		href="#start"
		onclick={(e) => scrollToSection(e, 'start')}
		class="inline-flex items-center gap-2.5 text-lg sm:text-xl font-bold tracking-tight no-underline"
	>
		<svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true" class="shrink-0">
			<path d="M1 0H13V22L7 16L1 22Z" fill="var(--v)" />
		</svg>
		<span>Checkpoint AI</span>
	</a>

	<nav aria-label="Primary navigation" class="flex items-center gap-5 sm:gap-7 text-sm sm:text-base">
		{#each navLinks as link}
			<a
				href={`#${link.id}`}
				onclick={(e) => scrollToSection(e, link.id)}
				class="link-underline hidden md:inline-block"
			>
				{link.label}
			</a>
		{/each}

		<button
			type="button"
			onclick={theme.toggle}
			aria-label={theme.current === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
			class="link-underline font-mono-meta text-xs uppercase tracking-wider px-2.5 py-1.5 border border-[var(--line)] rounded-md hover:border-[var(--v)] transition-colors cursor-pointer"
		>
			{theme.current === 'dark' ? 'Light mode' : 'Dark mode'}
		</button>

		<a
			href={page.data.user ? '/dashboard' : '/login'}
			class="font-mono-meta text-xs uppercase tracking-wider px-3 py-1.5 bg-[var(--ink)] text-[var(--bg)] hover:bg-[var(--v)] hover:text-white rounded-md transition-colors no-underline"
		>
			{page.data.user ? 'Open App' : 'Sign in'}
		</a>
	</nav>
</header>
