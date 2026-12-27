<script>
	import { onMount, setContext } from 'svelte';
	import { invalidate } from '$app/navigation';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';

	/** @type {{ data: import('./$types').LayoutData, children: import('svelte').Snippet }} */
	let { data, children } = $props();

	/** @type {'light' | 'dark'} */
	let theme = $state('light');

	function syncInitialTheme() {
		try {
			const stored = localStorage.getItem('cpt');
			if (stored === 'light' || stored === 'dark') {
				return stored;
			}
			return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
		} catch {
			return 'light';
		}
	}

	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = theme;
		try {
			localStorage.setItem('cpt', theme);
		} catch {
			// Ignore storage errors in restricted contexts
		}
	}

	setContext('theme', {
		get current() {
			return theme;
		},
		toggle: toggleTheme
	});

	onMount(() => {
		theme = syncInitialTheme();
		document.documentElement.dataset.theme = theme;

		const supabase = data.supabase;
		if (!supabase) return;

		const {
			data: { subscription }
		} = supabase.auth.onAuthStateChange((event) => {
			if (
				event === 'SIGNED_IN' ||
				event === 'SIGNED_OUT' ||
				event === 'TOKEN_REFRESHED' ||
				event === 'USER_UPDATED'
			) {
				invalidate('supabase:auth');
			}
		});

		return () => {
			subscription.unsubscribe();
		};
	});
</script>

<svelte:head>
	<title>Checkpoint AI — Never lose your place.</title>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
