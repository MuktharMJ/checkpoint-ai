<script>
	import { onMount } from 'svelte';
	import { JOURNEY_NODES, JOURNEY_PATH } from '#lib/data/landing.js';

	let selectedIndex = $state(4);
	let scrollProgress = $state(1);

	/** @type {HTMLElement | null} */
	let sectionEl = $state(null);
	/** @type {SVGPathElement | null} */
	let pathEl = $state(null);
	/** @type {SVGGElement | null} */
	let markerEl = $state(null);

	const activeNode = $derived(JOURNEY_NODES[selectedIndex]);

	/**
	 * @param {KeyboardEvent} event
	 * @param {number} index
	 */
	function handleNodeKeydown(event, index) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			selectedIndex = index;
		}
	}

	onMount(() => {
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		const updatePath = () => {
			if (!sectionEl || !pathEl || !markerEl) return;

			const rect = sectionEl.getBoundingClientRect();
			const raw = reduced
				? 1
				: Math.min(1, Math.max(0, (window.innerHeight * 0.85 - rect.top) / (window.innerHeight * 0.9)));
			scrollProgress = raw;

			const length = pathEl.getTotalLength();
			const point = pathEl.getPointAtLength(length * raw);
			pathEl.style.strokeDasharray = `${length}`;
			pathEl.style.strokeDashoffset = `${length * (1 - raw)}`;
			markerEl.setAttribute('transform', `translate(${point.x} ${point.y})`);
		};

		updatePath();
		window.addEventListener('scroll', updatePath, { passive: true });
		window.addEventListener('resize', updatePath, { passive: true });

		return () => {
			window.removeEventListener('scroll', updatePath);
			window.removeEventListener('resize', updatePath);
		};
	});
</script>

<section
	id="journey"
	bind:this={sectionEl}
	class="bg-[#12141b] text-[#ecedf2] px-6 sm:px-10 lg:px-[6vw] lg:pl-[8vw] py-20 lg:py-28 transition-[clip-path] duration-300"
	style={`--v: #9d80ff; --line: #333746; --mute: #9a9eae; clip-path: inset(0 ${Math.max(0, 3.5 - scrollProgress * 10)}vw 0 ${Math.max(0, 3.5 - scrollProgress * 10)}vw);`}
>
	<div class="reveal">
		<p class="font-mono-meta text-xs uppercase tracking-[0.16em] text-[#9d80ff] mb-4">
			Your Journey // Sample Save Timeline
		</p>
		<h2 class="font-display text-[clamp(2.6rem,7vw,6.2rem)]">
			Put it down in March.<br />Pick it up in December.
		</h2>
	</div>

	<div class="overflow-x-auto mt-10 pb-2">
		<svg viewBox="0 0 1000 300" class="w-full min-w-[680px] block" aria-label="Sample gaming timeline">
			<path
				class="dash-march"
				d={JOURNEY_PATH}
				fill="none"
				stroke="var(--line)"
				stroke-width="2"
			/>
			<path
				bind:this={pathEl}
				d={JOURNEY_PATH}
				fill="none"
				stroke="var(--v)"
				stroke-width="4"
			/>

			{#each JOURNEY_NODES as node, i}
				<g
					class="cursor-pointer group focus:outline-none"
					tabindex="0"
					role="button"
					aria-label={`${node.title} — ${node.status}`}
					aria-pressed={selectedIndex === i}
					onclick={() => (selectedIndex = i)}
					onkeydown={(e) => handleNodeKeydown(e, i)}
				>
					<circle cx={node.x} cy={node.y} r="32" fill="transparent" />
					<rect
						x={node.x - 9}
						y={node.y - 9}
						width="18"
						height="18"
						fill={selectedIndex === i ? 'var(--v)' : '#ecedf2'}
						class="transition-transform duration-200 group-hover:scale-125 group-focus-visible:scale-125"
						style="transform-box: fill-box; transform-origin: center;"
					/>
					<text
						x={node.x}
						y={node.y + 44}
						text-anchor="middle"
						fill={selectedIndex === i ? '#ecedf2' : 'var(--mute)'}
						font-size="14"
						font-weight={selectedIndex === i ? '700' : '400'}
					>
						{node.title}
					</text>
				</g>
			{/each}

			<g bind:this={markerEl}>
				<path d="M-9-52H9V-20L0-28L-9-20Z" fill="var(--v)" />
			</g>
		</svg>
	</div>

	<div
		aria-live="polite"
		class="mt-6 pt-6 border-t border-[#282b37] flex flex-col sm:flex-row sm:items-baseline justify-between gap-4"
	>
		<p class="text-xl sm:text-2xl leading-snug">
			<span class="font-bold text-white">{activeNode.title}.</span>
			<span class="text-[#c8cbd6]"> {activeNode.summary}</span>
		</p>
		<span class="font-mono-meta text-xs uppercase tracking-wider text-[#9d80ff] shrink-0">
			{activeNode.status} · Sample save data
		</span>
	</div>
</section>
