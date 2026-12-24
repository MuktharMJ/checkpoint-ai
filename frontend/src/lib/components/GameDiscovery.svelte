<script>
	import { onMount } from 'svelte';
	import { DISCOVERY_PICKS } from '#lib/data/landing.js';

	let selectedIndex = $state(0);
	let reducedMotion = $state(false);
	/** @type {[number, number]} */
	let offset = $state([0, 0]);

	const activePick = $derived(DISCOVERY_PICKS[selectedIndex]);

	/**
	 * @param {PointerEvent} event
	 */
	function handlePointerMove(event) {
		if (reducedMotion || event.pointerType === 'touch') return;
		const target = /** @type {SVGSVGElement} */ (event.currentTarget);
		const rect = target.getBoundingClientRect();
		offset = [
			((event.clientX - rect.left) / rect.width) * 30 - 15,
			((event.clientY - rect.top) / rect.height) * 30 - 15
		];
	}

	onMount(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		reducedMotion = media.matches;

		const onMotionChange = (/** @type {MediaQueryListEvent} */ e) => {
			reducedMotion = e.matches;
		};
		media.addEventListener('change', onMotionChange);

		return () => media.removeEventListener('change', onMotionChange);
	});
</script>

<section id="discover" class="px-6 sm:px-10 lg:px-[6vw] lg:pl-[8vw] py-20 lg:py-28">
	<div class="reveal">
		<p class="font-mono-meta text-xs uppercase tracking-[0.16em] text-[var(--v)] mb-4">
			Discovery // Sample Recommendations
		</p>
		<h2 class="font-display text-[clamp(2.6rem,7vw,6.2rem)]">
			Finished one?<br />Here’s why the next.
		</h2>
	</div>

	<div class="reveal grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-[6vw] mt-12 items-start">
		<div>
			<div role="group" aria-label="Sample game recommendations">
				{#each DISCOVERY_PICKS as pick, i}
					<button
						type="button"
						aria-pressed={selectedIndex === i}
						onmouseenter={() => (selectedIndex = i)}
						onfocus={() => (selectedIndex = i)}
						onclick={() => (selectedIndex = i)}
						class="block w-full text-left border-b border-[var(--line)] py-5 font-display text-[clamp(1.75rem,3.8vw,3.4rem)] leading-none transition-all duration-300 cursor-pointer {selectedIndex === i
							? 'pl-5 text-[var(--v)]'
							: 'hover:pl-5 hover:text-[var(--v)]'}"
					>
						{pick.title}
					</button>
				{/each}
			</div>

			<div class="mt-6 space-y-1" aria-live="polite">
				<p class="text-lg sm:text-xl text-[var(--ink)]">{activePick.reason}</p>
				<p class="font-mono-meta text-xs text-[var(--mute)]">
					Sample recommendation preview — live IGDB + AI matching arrives in a later sprint.
				</p>
			</div>
		</div>

		<!-- Original Parallax SVG Landscape -->
		<div class="relative border border-[var(--line)] overflow-hidden bg-[#0b0c11]">
			{#key selectedIndex}
				<svg
					viewBox="0 0 400 500"
					preserveAspectRatio="xMidYMid slice"
					aria-hidden="true"
					onpointermove={handlePointerMove}
					onpointerleave={() => (offset = [0, 0])}
					class="w-full aspect-[4/5] max-h-[600px] block"
				>
					<rect width="400" height="500" fill={activePick.sky} />
					<circle cx="260" cy="150" r="68" fill={activePick.sun} />

					<g
						style={`transform: translate(${offset[0] * 0.4}px, ${(offset[1] * 0.4) / 2}px); transition: transform 0.3s ease-out;`}
					>
						<path
							d="M-40 330L60 210L130 290L230 180L330 300L440 220V520H-40Z"
							fill="#0b0c11"
							opacity="0.35"
						/>
					</g>

					<g
						style={`transform: translate(${offset[0] * 0.9}px, ${(offset[1] * 0.9) / 2}px); transition: transform 0.3s ease-out;`}
					>
						<path
							d="M-40 390Q80 290 180 380T440 350V520H-40Z"
							fill="#0b0c11"
							opacity="0.65"
						/>
					</g>

					<g
						style={`transform: translate(${offset[0] * 1.5}px, ${(offset[1] * 1.5) / 2}px); transition: transform 0.3s ease-out;`}
					>
						<path
							d="M-40 450Q120 400 220 440T440 420V520H-40ZM96 432v-34h8v34zM100 372a9 9 0 1 0 .1 0zM92 400l8-18 8 18z"
							fill="#0b0c11"
						/>
					</g>

					{#each Array.from({ length: 24 }) as _, i}
						<circle
							class="ember-fall"
							cx={(i * 67) % 400}
							cy={460}
							r="1.5"
							fill={activePick.sun}
							opacity="0.65"
							style={`animation-duration: ${6 + (i % 7)}s; animation-delay: ${-i * 0.7}s;`}
						/>
					{/each}
				</svg>
			{/key}
			<p class="absolute bottom-3 right-3 px-2.5 py-1 bg-black/55 font-mono-meta text-[11px] text-white/80">
				Original artwork, not official game art
			</p>
		</div>
	</div>
</section>
