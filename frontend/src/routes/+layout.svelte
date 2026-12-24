<script>
	import { onMount } from 'svelte';
	import { setContext } from 'svelte';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';

	/** @type {{ children: import('svelte').Snippet }} */
	let { children } = $props();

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
	});
</script>

<svelte:head>
	<title>Checkpoint AI — Never lose your place.</title>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
