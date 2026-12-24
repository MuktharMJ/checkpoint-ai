<script>
	import { onMount } from 'svelte';
	import Header from '#lib/components/Header.svelte';
	import CheckpointRail from '#lib/components/CheckpointRail.svelte';
	import HeroSaveStage from '#lib/components/HeroSaveStage.svelte';
	import SpoilerShield from '#lib/components/SpoilerShield.svelte';
	import JourneyTimeline from '#lib/components/JourneyTimeline.svelte';
	import GameDiscovery from '#lib/components/GameDiscovery.svelte';
	import CreedSection from '#lib/components/CreedSection.svelte';
	import Footer from '#lib/components/Footer.svelte';

	onMount(() => {
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const revealElements = document.querySelectorAll('.reveal');

		if (reduced || !('IntersectionObserver' in window)) {
			revealElements.forEach((el) => el.classList.add('in'));
			return;
		}

		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) {
						entry.target.classList.add('in');
						observer.unobserve(entry.target);
					}
				}
			},
			{ threshold: 0.1 }
		);

		revealElements.forEach((el) => observer.observe(el));

		return () => observer.disconnect();
	});
</script>

<Header />
<CheckpointRail />

<main>
	<HeroSaveStage />
	<SpoilerShield />
	<JourneyTimeline />
	<GameDiscovery />
	<CreedSection />
</main>

<Footer />
