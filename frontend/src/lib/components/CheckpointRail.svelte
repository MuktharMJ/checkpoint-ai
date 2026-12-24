<script>
	import { onMount } from 'svelte';
	import { SECTIONS } from '#lib/data/landing.js';

	let progress = $state(0);
	let activeIndex = $state(0);

	/**
	 * Scroll to a section from the checkpoint rail.
	 * @param {MouseEvent} event
	 * @param {string} id
	 */
	function goTo(event, id) {
		event.preventDefault();
		const el = document.getElementById(id);
		if (el) {
			el.scrollIntoView();
		}
	}

	onMount(() => {
		const update = () => {
			const root = document.documentElement;
			const scrollable = root.scrollHeight - window.innerHeight;
			progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;

			let current = 0;
			for (let i = 0; i < SECTIONS.length; i += 1) {
				const el = document.getElementById(SECTIONS[i].id);
				if (el && el.getBoundingClientRect().top < window.innerHeight * 0.45) {
					current = i;
				}
			}
			activeIndex = current;
		};

		update();
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update, { passive: true });

		return () => {
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
		};
	});
</script>

<nav
	aria-label="Section progress"
	class="fixed left-3 sm:left-[2.6vw] top-[14vh] bottom-[10vh] w-[2px] bg-[var(--line)] z-20 hidden sm:block"
>
	<div
		class="absolute inset-0 bg-[var(--v)] origin-top"
		style={`transform: scaleY(${progress});`}
		aria-hidden="true"
	></div>

	{#each SECTIONS as section, i}
		<a
			href={`#${section.id}`}
			onclick={(e) => goTo(e, section.id)}
			aria-label={`Jump to ${section.label}`}
			aria-current={i === activeIndex ? 'location' : undefined}
			title={section.label}
			class="absolute -left-[5px] w-3 h-3 rotate-45 border-2 transition-all duration-200 {i <= activeIndex
				? 'bg-[var(--v)] border-[var(--v)] scale-110'
				: 'bg-[var(--bg)] border-[var(--line)] hover:border-[var(--v)]'}"
			style={`top: ${(i / (SECTIONS.length - 1)) * 100}%;`}
		></a>
	{/each}
</nav>
