<script>
	import { getContext, untrack } from 'svelte';
	import { page } from '$app/state';
	import Brand from '../Brand.svelte';
	import ThemeToggle from '../ThemeToggle.svelte';
	import { ArrowLeft, Compass, LayoutGrid, Library, LogOut, AudioLines, X } from '@lucide/svelte';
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

	const theme = getContext('theme');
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
		{ href: '/companion', label: 'Companion', icon: AudioLines },
		{ href: '/discover', label: 'Discover', icon: Compass }
	];

	/**
	 * @param {string} href
	 */
	function isActive(href) {
		return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
	}
</script>

<div class="app-shell-theme shell">
	<a class="skip" href="#main">Skip to content</a>

	<!-- Refined Desktop Sidebar Navigation (restored alongside Codex palette & accessibility) -->
	<aside class="desktop-sidebar" aria-label="Application navigation">
		<div class="sidebar-top">
			<a href="/dashboard" class="sidebar-brand" aria-label="Checkpoint AI overview">
				<Brand />
			</a>
			<nav aria-label="Main">
				{#each navItems as item}
					<a href={item.href} aria-current={isActive(item.href) ? 'page' : undefined}>
						<item.icon size={18} />
						<span class="flex-1">{item.label}</span>
						{#if item.href === '/library' && libraryStore.counts.all > 0}
							<span class="nav-count">{libraryStore.counts.all}</span>
						{/if}
					</a>
				{/each}
			</nav>
		</div>

		<div class="sidebar-bottom">
			{#if user && libraryStore.syncState !== 'idle'}
				<div class="sync-row" role="status">
					<span class={libraryStore.syncState === 'error' ? 'sync-err' : 'sync-label'}>
						{#if libraryStore.syncState === 'loading'}Loading cloud…
						{:else if libraryStore.syncState === 'saving'}Syncing {libraryStore.pendingCount}…
						{:else if libraryStore.syncState === 'error'}Sync paused ({libraryStore.pendingCount})
						{:else}Cloud synced{/if}
					</span>
					{#if libraryStore.syncState === 'error'}
						<button
							type="button"
							onclick={() =>
								libraryStore.pendingCount
									? libraryStore.retryPendingSync()
									: libraryStore.init(user?.id, supabase, { force: true })}
						>
							Retry
						</button>
					{/if}
				</div>
			{/if}

			<div class="sidebar-account-row">
				<button
					type="button"
					class="sidebar-account-btn"
					aria-label={account.initials + ' account options'}
					popovertarget="account"
				>
					<span class="avatar" aria-hidden="true">
						{#if account.avatarUrl}<img
								src={account.avatarUrl}
								referrerpolicy="no-referrer"
								alt=""
							/>{:else}{account.initials}{/if}
					</span>
					<span class="account-meta">
						<strong>{account.name}</strong>
						{#if account.email}<small>{account.email}</small>{/if}
					</span>
				</button>
				<ThemeToggle />
			</div>
		</div>
	</aside>

	<!-- Mobile Compact Header & Bottom Navigation -->
	<header class="mobile-header">
		<div class="wrap bar">
			<a href="/dashboard"><Brand /></a>
			<nav class="mobile-nav" aria-label="Mobile navigation">
				{#each navItems as item}
					<a href={item.href} aria-current={isActive(item.href) ? 'page' : undefined}>
						<item.icon size={18} />{item.label}
					</a>
				{/each}
			</nav>
			<div class="tools">
				{#if user && libraryStore.syncState !== 'idle'}
					<span class="sync" role="status">
						{#if libraryStore.syncState === 'loading'}Loading…
						{:else if libraryStore.syncState === 'saving'}Syncing {libraryStore.pendingCount}…
						{:else if libraryStore.syncState === 'error'}Sync paused
						{:else}Synced{/if}
					</span>
				{/if}
				<ThemeToggle />
				<button
					class="avatar"
					aria-label={account.initials + ' account options'}
					popovertarget="account"
				>
					{#if account.avatarUrl}<img
							src={account.avatarUrl}
							referrerpolicy="no-referrer"
							alt=""
						/>{:else}{account.initials}{/if}
				</button>
			</div>
		</div>
	</header>

	<div id="account" popover="auto" class="glass-panel">
		<strong>{account.name}</strong>
		{#if account.email}<p>{account.email}</p>{/if}
		<a href="/"><ArrowLeft size={16} />Back to home</a>
		<form method="POST" action="/logout" onsubmit={handleLogoutSubmit}>
			<button><LogOut size={16} />Sign out</button>
		</form>
	</div>

	<div class="workspace-body">
		<main class="workspace-main" id="main">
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

			{#if libraryStore.storageError}
				<div class="notice" role="alert">
					{libraryStore.storageError}<button
						aria-label="Dismiss storage error"
						onclick={() => libraryStore.clearError()}
					>
						<X size={16} />
					</button>
				</div>
			{/if}
			{#if libraryStore.syncState === 'error'}
				<div class="notice" role="alert">
					Couldn’t sync your library. Changes may be pending.
					<button
						onclick={() =>
							libraryStore.pendingCount
								? libraryStore.retryPendingSync()
								: libraryStore.init(user?.id, supabase, { force: true })}
					>
						Retry
					</button>
				</div>
			{/if}
			{#if (!libraryStore.initialized || libraryStore.loading) && !libraryStore.entries.length && page.url.pathname !== '/discover'}
				<div role="status" class="space-y-6">
					<span class="eyebrow">Loading library…</span>
					<div class="shelf animate-pulse">
						{#each Array(5) as _}<div class="aspect-[3/4] rounded-lg bg-[var(--line)]"></div>{/each}
					</div>
				</div>
			{:else}
				{@render children()}
			{/if}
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

		<footer class="workspace-footer">
			Game data and artwork from <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">
				IGDB
			</a>. Trademarks belong to their respective owners.
		</footer>
	</div>
</div>

<style>
	.shell {
		min-height: 100dvh;
		display: flex;
		flex-direction: row;
	}
	.skip {
		position: fixed;
		left: 1rem;
		top: -100px;
		padding: 10px;
		background: var(--surface);
		z-index: 50;
	}
	.skip:focus {
		top: 1rem;
	}
	.desktop-sidebar {
		width: 224px;
		flex: none;
		position: sticky;
		top: 0;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		background: var(--glass-bg);
		backdrop-filter: blur(22px) saturate(135%);
		border-right: 1px solid var(--line);
		z-index: 20;
	}
	.sidebar-top {
		padding: 22px 14px;
		display: grid;
		gap: 26px;
	}
	.sidebar-brand {
		padding-inline: 10px;
	}
	.desktop-sidebar nav {
		display: grid;
		gap: 4px;
	}
	.desktop-sidebar nav a {
		position: relative;
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 10px 12px;
		border-radius: 8px;
		font-size: 0.92rem;
		font-weight: 520;
		color: var(--mute);
	}
	.desktop-sidebar nav a:hover {
		color: var(--ink);
		background: var(--surface-elevated);
	}
	.desktop-sidebar nav a[aria-current] {
		color: var(--ink);
		background: var(--surface-elevated);
		font-weight: 600;
	}
	.desktop-sidebar nav a[aria-current]::before {
		content: '';
		position: absolute;
		left: 0;
		top: 8px;
		bottom: 8px;
		width: 3px;
		border-radius: 99px;
		background: var(--signal);
	}
	.nav-count {
		font-size: 0.74rem;
		color: var(--mute);
	}
	.sidebar-bottom {
		padding: 14px;
		border-top: 1px solid var(--line);
		display: grid;
		gap: 10px;
	}
	.sync-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 7px 10px;
		border-radius: 7px;
		background: var(--surface);
		border: 1px solid var(--line);
		font-size: 0.75rem;
	}
	.sync-label {
		color: var(--mute);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sync-err {
		color: var(--danger);
	}
	.sync-row button {
		color: var(--v);
		font-weight: 600;
	}
	.sidebar-account-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}
	.sidebar-account-row :global(.icon-button) {
		border: 0;
		width: 36px;
		min-height: 36px;
	}
	.sidebar-account-btn {
		display: flex;
		align-items: center;
		gap: 9px;
		min-width: 0;
		flex: 1;
		padding: 5px 6px;
		border-radius: 8px;
		text-align: left;
	}
	.sidebar-account-btn:hover {
		background: var(--surface-elevated);
	}
	.account-meta {
		min-width: 0;
		display: grid;
		line-height: 1.25;
	}
	.account-meta strong {
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.account-meta small {
		font-size: 0.72rem;
		color: var(--mute);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.mobile-header {
		display: none;
		position: sticky;
		top: 0;
		z-index: 20;
		background: var(--glass-bg);
		backdrop-filter: blur(22px) saturate(130%);
		border-bottom: 1px solid var(--line);
	}
	.bar,
	.tools,
	.mobile-nav,
	.mobile-nav a,
	#account :is(a, button),
	.notice {
		display: flex;
		align-items: center;
	}
	.bar {
		justify-content: space-between;
		height: 64px;
		gap: 1rem;
	}
	.tools {
		gap: 10px;
	}
	.tools :global(.icon-button) {
		border: none;
	}
	.sync {
		color: var(--mute);
		font-size: 0.78rem;
	}
	.avatar {
		width: 34px;
		height: 34px;
		flex: none;
		border-radius: 50%;
		background: var(--ink);
		color: var(--bg);
		font-size: 0.78rem;
		font-weight: 600;
		display: inline-grid;
		place-items: center;
		overflow: hidden;
	}
	.avatar img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	#account {
		position: fixed;
		inset: auto auto 72px 14px;
		border-radius: 14px;
		width: min(260px, 90vw);
		padding: 18px;
		color: var(--ink);
		overflow-wrap: anywhere;
		font-size: 0.9rem;
	}
	#account p {
		font-size: 0.82rem;
		color: var(--mute);
	}
	#account a {
		margin-top: 14px;
		border-top: 1px solid var(--line);
	}
	#account :is(a, button) {
		gap: 10px;
		padding: 10px 0;
		width: 100%;
	}
	#account :is(a, button):hover,
	.notice button {
		color: var(--v);
	}
	.workspace-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.workspace-main,
	.workspace-footer {
		width: min(calc(100% - 2 * clamp(1.25rem, 3.5vw, 3.5rem)), 1340px);
		margin-inline: auto;
	}
	.workspace-main {
		flex: 1;
		padding-block: clamp(26px, 3.5vw, 52px) 68px;
	}
	.notice {
		margin-bottom: 24px;
		gap: 16px;
		justify-content: space-between;
		font-size: 0.9rem;
		background: var(--v-soft);
		padding: 14px 18px;
	}
	.workspace-footer {
		padding-block: 24px;
		border-top: 1px solid var(--line);
		color: var(--mute);
		font-size: 0.8rem;
	}
	.workspace-footer a {
		text-decoration: underline;
	}
	@media (max-width: 1000px) {
		.shell {
			flex-direction: column;
			padding-bottom: calc(68px + env(safe-area-inset-bottom));
		}
		.desktop-sidebar {
			display: none;
		}
		.mobile-header {
			display: block;
		}
		.mobile-nav {
			position: fixed;
			top: calc(100dvh - 68px - env(safe-area-inset-bottom));
			left: 0;
			width: 100%;
			height: calc(68px + env(safe-area-inset-bottom));
			padding-bottom: env(safe-area-inset-bottom);
			background: var(--surface);
			border-top: 1px solid var(--line);
			gap: 0;
		}
		.mobile-nav a {
			flex: 1;
			height: 100%;
			position: relative;
			flex-direction: column;
			justify-content: center;
			gap: 4px;
			font-size: 0.74rem;
			font-weight: 520;
			color: var(--mute);
		}
		.mobile-nav a[aria-current] {
			color: var(--ink);
		}
		.mobile-nav a[aria-current]:after {
			content: '';
			position: absolute;
			top: 0;
			background: var(--signal);
			height: 3px;
			width: 38px;
		}
		#account {
			inset: 68px 1rem auto auto;
		}
	}
	@media (max-width: 540px) {
		.sync {
			display: none;
		}
		.tools {
			gap: 4px;
		}
	}
</style>
