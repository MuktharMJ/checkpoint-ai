<script>
	import { getContext, untrack } from 'svelte';
	import { page } from '$app/state';
	import { fade } from 'svelte/transition';
	import {
		ArrowLeft,
		ChevronUp,
		Compass,
		LayoutGrid,
		Library,
		LogOut,
		Menu,
		MessageSquare,
		Moon,
		Sun,
		X
	} from '@lucide/svelte';
	import { formatAccountDisplay } from '#lib/auth/redirects.js';
	import { setAuthTokenProvider } from '#lib/api.js';
	import {
		buildMigrationPreview,
		detectLocalMigrationBundle
	} from '#lib/migration/localMigration.js';
	import {
		executeMigration,
		loadMigrationState,
		saveMigrationState,
		shouldPromptMigration
	} from '#lib/migration/migrationRunner.js';
	import MigrationBanner from '#lib/components/migration/MigrationBanner.svelte';
	import MigrationDialog from '#lib/components/migration/MigrationDialog.svelte';
	import { libraryStore } from '#lib/stores/library.svelte.js';
	import { companionStore } from '#lib/stores/companion.svelte.js';

	/**
	 * @type {{
	 *   user?: App.VerifiedUserSummary | null,
	 *   profile?: { displayName?: string | null, avatarUrl?: string | null } | null,
	 *   supabase?: any,
	 *   children: import('svelte').Snippet
	 * }}
	 */
	let { user = null, profile = null, supabase = null, children } = $props();

	const theme = getContext('theme');

	let mobileMenuOpen = $state(false);
	let accountMenuOpen = $state(false);

	/** @type {Awaited<ReturnType<typeof detectLocalMigrationBundle>> | null} */
	let migrationBundle = $state(null);
	/** @type {'keep_cloud' | 'replace_local'} */
	let migrationStrategy = $state('keep_cloud');
	let migrationPromptVisible = $state(false);
	let migrationResumable = $state(false);
	let migrationDialogOpen = $state(false);
	let migrationRunning = $state(false);
	/** @type {{ completed: number, total: number, label: string } | null} */
	let migrationProgress = $state(null);
	/** @type {any} */
	let migrationResult = $state(null);
	let migrationRunSeq = 0;

	const migrationPreview = $derived(
		migrationBundle
			? buildMigrationPreview(
					migrationBundle,
					{
						entries: libraryStore.entries,
						checkpoints: libraryStore.checkpoints,
						conversations: libraryStore.conversations,
						preferences: { theme: theme.current }
					},
					migrationStrategy
				)
			: null
	);

	const account = $derived(
		formatAccountDisplay({
			email: user?.email ?? null,
			displayName: profile?.displayName ?? null,
			avatarUrl: profile?.avatarUrl ?? user?.user_metadata?.avatar_url ?? null,
			fullName: user?.user_metadata?.full_name ?? null
		})
	);

	/**
	 * @param {any} client
	 */
	function configureAuthProvider(client) {
		if (client) {
			setAuthTokenProvider({
				getAccessToken: async () => {
					const { data } = await client.auth.getSession();
					return data?.session?.access_token ?? null;
				},
				refreshAccessToken: async () => {
					const { data, error } = await client.auth.refreshSession();
					if (error) return null;
					return data?.session?.access_token ?? null;
				}
			});
		} else {
			setAuthTokenProvider({
				getAccessToken: async () => null,
				refreshAccessToken: async () => null
			});
		}
	}

	if (typeof window !== 'undefined') {
		untrack(() => configureAuthProvider(supabase));
	}

	$effect(() => {
		configureAuthProvider(supabase);
	});

	$effect(() => {
		const uid = user?.id ?? null;
		migrationRunSeq += 1;
		migrationDialogOpen = false;
		migrationResult = null;
		companionStore.resetSessionState();
		libraryStore.init(uid, supabase);
	});

	$effect(() => {
		const uid = user?.id ?? null;
		if (!uid || !supabase || !libraryStore.initialized || libraryStore.syncState === 'loading') {
			migrationPromptVisible = false;
			return;
		}
		let cancelled = false;
		detectLocalMigrationBundle(uid).then((bundle) => {
			if (cancelled || user?.id !== uid) return;
			const savedState = loadMigrationState(uid);
			migrationBundle = bundle;
			migrationResumable =
				(savedState.status === 'in_progress' || savedState.status === 'error') &&
				savedState.sourceFingerprint === bundle.sourceFingerprint;
			migrationPromptVisible = shouldPromptMigration(bundle, savedState);
		});
		return () => {
			cancelled = true;
		};
	});

	function dismissMigrationPrompt() {
		if (!user?.id || !migrationBundle) return;
		saveMigrationState(user.id, {
			...loadMigrationState(user.id),
			userId: user.id,
			sourceFingerprint: migrationBundle.sourceFingerprint,
			status: 'dismissed'
		});
		migrationPromptVisible = false;
	}

	/**
	 * @param {boolean} confirmReplace
	 */
	async function handleStartMigration(confirmReplace) {
		if (!user?.id || !supabase || !migrationBundle || !migrationPreview) return;
		if (libraryStore.pendingCount > 0) {
			await libraryStore.retryPendingSync();
			if (libraryStore.pendingCount > 0) return;
		}
		const targetUid = user.id;
		const seq = ++migrationRunSeq;
		migrationRunning = true;
		migrationResult = null;
		migrationProgress = { completed: 0, total: 1, label: 'Preparing migration...' };

		const res = await executeMigration({
			supabase,
			userId: targetUid,
			bundle: migrationBundle,
			preview: migrationPreview,
			confirmReplace,
			isCancelled: () => user?.id !== targetUid || seq !== migrationRunSeq,
			onProgress: (p) => {
				if (seq === migrationRunSeq) migrationProgress = p;
			}
		});

		if (seq !== migrationRunSeq || user?.id !== targetUid) return;
		migrationRunning = false;
		migrationResult = res;

		if (res?.ok) {
			migrationPromptVisible = false;
			await libraryStore.init(targetUid, supabase, { force: true });
		}
	}

	function handleLogoutSubmit() {
		migrationRunSeq += 1;
		migrationDialogOpen = false;
		companionStore.resetSessionState();
		libraryStore.resetSessionState();
	}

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
		if (event.key === 'Escape') {
			if (mobileMenuOpen) closeMenu();
			if (accountMenuOpen) accountMenuOpen = false;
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

		<div class="p-4 border-t border-[var(--line)] space-y-2">
			{#if user && libraryStore.syncState !== 'idle'}
				<div class="px-2 py-1.5 border border-[var(--line)] bg-[var(--bg)] flex items-center justify-between gap-2 text-[11px] font-mono-meta">
					<span class="truncate {libraryStore.syncState === 'error' ? 'text-rose-500' : 'text-[var(--mute)]'}">
						{#if libraryStore.syncState === 'loading'}
							Loading cloud...
						{:else if libraryStore.syncState === 'saving'}
							Syncing ({libraryStore.pendingCount})...
						{:else if libraryStore.syncState === 'error'}
							Sync error ({libraryStore.pendingCount})
						{:else}
							Cloud synced
						{/if}
					</span>
					{#if libraryStore.syncState === 'error'}
						<button
							type="button"
							onclick={() => libraryStore.retryPendingSync()}
							class="text-[var(--v)] hover:underline uppercase cursor-pointer shrink-0"
						>
							Retry
						</button>
					{/if}
				</div>
			{/if}

			{#if user}
				<div class="relative">
					<button
						type="button"
						onclick={() => (accountMenuOpen = !accountMenuOpen)}
						aria-expanded={accountMenuOpen}
						aria-haspopup="menu"
						class="w-full flex items-center gap-2.5 px-2 py-2 rounded text-left hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
					>
						{#if account.avatarUrl}
							<img
								src={account.avatarUrl}
								alt={`${account.name} avatar`}
								referrerpolicy="no-referrer"
								class="w-7 h-7 rounded-full object-cover border border-[var(--line)] shrink-0"
							/>
						{:else}
							<span
								class="w-7 h-7 rounded-full bg-[var(--v-soft)] text-[var(--v)] border border-[var(--line)] flex items-center justify-center font-mono-meta text-[11px] font-semibold shrink-0"
							>
								{account.initials}
							</span>
						{/if}
						<span class="min-w-0 flex-1">
							<span class="block text-xs font-medium text-[var(--ink)] truncate">
								{account.name}
							</span>
							{#if account.email}
								<span class="block text-[10px] text-[var(--mute)] truncate">
									{account.email}
								</span>
							{/if}
						</span>
						<ChevronUp
							class="w-3.5 h-3.5 text-[var(--mute)] shrink-0 transition-transform {accountMenuOpen
								? 'rotate-180'
								: ''}"
						/>
					</button>

					{#if accountMenuOpen}
						<div
							role="menu"
							class="mt-1 p-1 border border-[var(--line)] bg-[var(--bg)] space-y-1"
						>
							<form method="POST" action="/logout" onsubmit={handleLogoutSubmit}>
								<button
									type="submit"
									role="menuitem"
									class="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-[var(--mute)] hover:text-rose-500 hover:bg-[var(--surface-elevated)] rounded transition-colors cursor-pointer"
								>
									<LogOut class="w-3.5 h-3.5" />
									<span>Sign out</span>
								</button>
							</form>
						</div>
					{/if}
				</div>
			{/if}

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

				<div class="pt-4 border-t border-[var(--line)] space-y-2">
					{#if user}
						<div class="flex items-center gap-2.5 px-2.5 py-1.5">
							{#if account.avatarUrl}
								<img
									src={account.avatarUrl}
									alt={`${account.name} avatar`}
									referrerpolicy="no-referrer"
									class="w-7 h-7 rounded-full object-cover border border-[var(--line)] shrink-0"
								/>
							{:else}
								<span
									class="w-7 h-7 rounded-full bg-[var(--v-soft)] text-[var(--v)] border border-[var(--line)] flex items-center justify-center font-mono-meta text-[11px] font-semibold shrink-0"
								>
									{account.initials}
								</span>
							{/if}
							<div class="min-w-0 flex-1">
								<p class="text-xs font-medium text-[var(--ink)] truncate m-0">{account.name}</p>
								{#if account.email}
									<p class="text-[10px] text-[var(--mute)] truncate m-0">{account.email}</p>
								{/if}
							</div>
						</div>
						<form method="POST" action="/logout" onsubmit={handleLogoutSubmit}>
							<button
								type="submit"
								class="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-[var(--mute)] hover:text-rose-500 rounded cursor-pointer"
							>
								<LogOut class="w-3.5 h-3.5" />
								<span>Sign out</span>
							</button>
						</form>
					{/if}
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
			{#if user && migrationPromptVisible && migrationBundle}
				<MigrationBanner
					gameCount={migrationBundle.entries.length}
					checkpointCount={migrationBundle.checkpoints.length}
					isResumable={migrationResumable}
					onReview={() => {
						migrationResult = null;
						migrationDialogOpen = true;
					}}
					onDismiss={dismissMigrationPrompt}
				/>
			{/if}

			{@render children()}
		</main>

		<MigrationDialog
			open={migrationDialogOpen}
			bundle={migrationBundle}
			preview={migrationPreview}
			strategy={migrationStrategy}
			running={migrationRunning}
			progress={migrationProgress}
			result={migrationResult}
			pendingSyncCount={libraryStore.pendingCount}
			onStrategyChange={(next) => (migrationStrategy = next)}
			onStart={handleStartMigration}
			onClose={() => (migrationDialogOpen = false)}
		/>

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
