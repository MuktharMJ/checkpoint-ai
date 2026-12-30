<script>
	import { getContext } from 'svelte';
	import { Moon, Sun } from '@lucide/svelte';
	const theme = getContext('theme');
</script>

<button
	type="button"
	class="icon-button"
	aria-label={theme.current === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
	onclick={theme.toggle}
>
	{#if theme.current === 'dark'}<Sun size={18} />{:else}<Moon size={18} />{/if}
</button>
