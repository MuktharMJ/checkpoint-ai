<script>
	import { getContext, onMount } from 'svelte';
	import { page } from '$app/state';
	import { fade } from 'svelte/transition';
	import {
		ArrowLeft,
		Compass,
		LayoutGrid,
		Library,
		Menu,
		MessageSquare,
		Moon,
		Sun,
		X
	} from '@lucide/svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';

	/** @type {{ children: import('svelte').Snippet }} */
	let { children } = $props();

	const theme = getContext('theme');

	let mobileMenuOpen = $state(false);

	onMount(() => {
		libraryStore.init();
	});

	const navItems = [
		{ href: '/dashboard', label: 'Overview', icon: LayoutGrid },
		{ href: '/library', label: 'Library', icon: Library },
		{ href: '/companion', label: 'Companion', icon: MessageSquare },
		{ href: '/discover', label: 'Discover', icon: Compass }
	];

	/**
	 * @param {string} href
	 */
	function isActive(href) {
		return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
	}

	function closeMenu() {
		mobileMenuOpen = false;
	}

	$effect(() => {
		if (!mobileMenuOpen) return;

		const previousOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';

		return () => {
			document.documentElement.style.overflow = previousOverflow;
		};
	});

	/**
	 * @param {KeyboardEvent} event
	 */
	function handleWindowKeydown(event) {
		if (event.key === 'Escape' && mobileMenuOpen) {
			closeMenu();
		}
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="app-shell-theme font-product min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col lg:flex-row">
	<!-- Desktop Sidebar (~220px) -->
	<aside
		aria-label="Application navigation"
		class="hidden lg:flex lg:flex-col lg:justify-between w-[220px] shrink-0 border-r border-[var(--line)] bg-[var(--surface)] sticky top-0 h-dvh"
	>
		<div class="p-4 space-y-6">
			<a
				href="/dashboard"
				class="flex items-center gap-2.5 px-2.5 py-2 text-sm font-semibold tracking-tight text-[var(--ink)] hover:text-[var(--v)] transition-colors no-underline"
			>
				<svg width="12" height="18" viewBox="0 0 14 22" aria-hidden="true" class="shrink-0">
					<path d="M1 0H13V22L7 16L1 22Z" fill="var(--v)" />
				</svg>
				<span>Checkpoint AI</span>
			</a>

			<nav class="space-y-1">
				{#each navItems as item}
					<a
						href={item.href}
						aria-current={isActive(item.href) ? 'page' : undefined}
						class="flex items-center gap-2.5 px-2.5 py-2 text-sm font-medium rounded transition-colors no-underline {isActive(item.href)
							? 'bg-[var(--v-soft)] text-[var(--v)]'
							: 'text-[var(--mute)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)]'}"
					>
						<item.icon class="w-4 h-4 shrink-0" />
						<span class="flex-1">{item.label}</span>
						{#if item.href === '/library' && libraryStore.counts.all > 0}
							<span class="font-mono-meta text-[11px] text-[var(--mute)]">
								{libraryStore.counts.all}
							</span>
						{/if}
					</a>
				{/each}
			</nav>
		</div>

		<div class="p-4 border-t border-[var(--line)] space-y-1.5">
			<button
				type="button"
				onclick={theme.toggle}
				class="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-[var(--mute)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] rounded transition-colors cursor-pointer"
			>
				<span class="flex items-center gap-2">
					{#if theme.current === 'dark'}
						<Sun class="w-3.5 h-3.5" />
						<span>Light mode</span>
					{:else}
						<Moon class="w-3.5 h-3.5" />
						<span>Dark mode</span>
					{/if}
				</span>
			</button>

			<a
				href="/"
				class="flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-[var(--mute)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] rounded transition-colors no-underline"
			>
				<ArrowLeft class="w-3.5 h-3.5" />
				<span>Landing page</span>
			</a>
		</div>
	</aside>

	<!-- Mobile Header -->
	<header
		class="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-4 border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-sm"
	>
		<a
			href="/dashboard"
			class="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--ink)] no-underline"
		>
			<svg width="11" height="17" viewBox="0 0 14 22" aria-hidden="true">
				<path d="M1 0H13V22L7 16L1 22Z" fill="var(--v)" />
			</svg>
			<span>Checkpoint AI</span>
		</a>

		<div class="flex items-center gap-2">
			<button
				type="button"
				onclick={theme.toggle}
				aria-label={theme.current === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
				class="p-2 border border-[var(--line)] rounded text-[var(--mute)] hover:text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
			>
				{#if theme.current === 'dark'}
					<Sun class="w-4 h-4" />
				{:else}
					<Moon class="w-4 h-4" />
				{/if}
			</button>

			<button
				type="button"
				onclick={() => (mobileMenuOpen = true)}
				aria-label="Open navigation menu"
				aria-expanded={mobileMenuOpen}
				aria-controls="mobile-nav-drawer"
				class="p-2 border border-[var(--line)] rounded text-[var(--ink)] hover:border-[var(--v)] transition-colors cursor-pointer"
			>
				<Menu class="w-4 h-4" />
			</button>
		</div>
	</header>

	<!-- Mobile Navigation Drawer -->
	{#if mobileMenuOpen}
		<div
			transition:fade={{ duration: 150 }}
			id="mobile-nav-drawer"
			role="dialog"
			aria-modal="true"
			aria-label="Mobile navigation"
			class="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex lg:hidden"
		>
			<nav
				class="w-64 max-w-[80vw] h-dvh bg-[var(--surface)] border-r border-[var(--line)] p-4 flex flex-col justify-between shadow-2xl"
			>
				<div class="space-y-6">
					<div class="flex items-center justify-between pb-3 border-b border-[var(--line)]">
						<span class="text-sm font-semibold">Checkpoint AI</span>
						<button
							type="button"
							onclick={closeMenu}
							aria-label="Close navigation menu"
							class="p-1.5 border border-[var(--line)] rounded text-[var(--mute)] hover:text-[var(--ink)] cursor-pointer"
						>
							<X class="w-4 h-4" />
						</button>
					</div>

					<div class="space-y-1">
						{#each navItems as item}
							<a
								href={item.href}
								onclick={closeMenu}
								aria-current={isActive(item.href) ? 'page' : undefined}
								class="flex items-center gap-2.5 px-2.5 py-2.5 text-sm font-medium rounded transition-colors no-underline {isActive(item.href)
									? 'bg-[var(--v-soft)] text-[var(--v)]'
									: 'text-[var(--mute)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)]'}"
							>
								<item.icon class="w-4 h-4 shrink-0" />
								<span>{item.label}</span>
							</a>
						{/each}
					</div>
				</div>

				<div class="pt-4 border-t border-[var(--line)]">
					<a
						href="/"
						onclick={closeMenu}
						class="flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-[var(--mute)] hover:text-[var(--ink)] rounded no-underline"
					>
						<ArrowLeft class="w-3.5 h-3.5" />
						<span>Landing page</span>
					</a>
				</div>
			</nav>

			<button
				type="button"
				aria-label="Close navigation backdrop"
				onclick={closeMenu}
				class="flex-1 cursor-default"
			></button>
		</div>
	{/if}

	<!-- Main Content Area -->
	<div class="flex-1 min-w-0 flex flex-col">
		<main class="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
			{@render children()}
		</main>

		<footer class="border-t border-[var(--line)] py-5 px-4 sm:px-6 lg:px-8 text-xs text-[var(--mute)]">
			<div class="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
				<p class="m-0">
					Game metadata powered by
					<a
						href="https://www.igdb.com"
						target="_blank"
						rel="noopener noreferrer"
						class="text-[var(--v)] hover:underline font-medium"
					>
						IGDB
					</a>.
				</p>
				<p class="m-0 font-mono-meta">
					Game titles, trademarks, and cover artwork remain the property of their respective owners.
				</p>
			</div>
		</footer>
	</div>
</div>
