<script>
	import { onMount } from 'svelte';
	import { SAMPLE_SAVES } from '#lib/data/landing.js';

	let activeIndex = $state(0);
	let isHeld = $state(false);
	let previewOpen = $state(false);
	let reducedMotion = $state(false);

	/** @type {{ x: number, y: number }} */
	let pointer = $state({ x: 0, y: 0 });

	/** @type {HTMLElement | null} */
	let stageEl = $state(null);

	const activeSave = $derived(SAMPLE_SAVES[activeIndex]);

	/**
	 * @param {number} index
	 */
	function selectSave(index) {
		isHeld = true;
		if (activeIndex === index) {
			previewOpen = !previewOpen;
		} else {
			activeIndex = index;
			previewOpen = false;
		}
	}

	/**
	 * @param {PointerEvent} event
	 */
	function handlePointerMove(event) {
		if (reducedMotion || event.pointerType === 'touch' || !stageEl) return;
		const rect = stageEl.getBoundingClientRect();
		pointer = {
			x: (event.clientX - rect.left) / rect.width - 0.5,
			y: (event.clientY - rect.top) / rect.height - 0.5
		};
	}

	function handlePointerLeave() {
		pointer = { x: 0, y: 0 };
		isHeld = false;
	}

	/**
	 * @param {MouseEvent} event
	 */
	function scrollToSpoilers(event) {
		event.preventDefault();
		document.getElementById('spoilers')?.scrollIntoView();
	}

	/**
	 * @param {MouseEvent} event
	 */
	function scrollToJourney(event) {
		event.preventDefault();
		document.getElementById('journey')?.scrollIntoView();
	}

	onMount(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		reducedMotion = media.matches;

		const onMotionChange = (/** @type {MediaQueryListEvent} */ e) => {
			reducedMotion = e.matches;
		};
		media.addEventListener('change', onMotionChange);

		const interval = setInterval(() => {
			if (!isHeld && !previewOpen && !reducedMotion) {
				activeIndex = (activeIndex + 1) % SAMPLE_SAVES.length;
			}
		}, 6000);

		return () => {
			clearInterval(interval);
			media.removeEventListener('change', onMotionChange);
		};
	});
</script>

<section
	id="start"
	class="relative grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] items-center gap-10 lg:gap-12 px-6 sm:px-10 lg:px-[6vw] lg:pl-[8vw] pt-10 pb-16 lg:py-16 min-h-[calc(100vh-76px)]"
>
	<!-- Left Editorial Column -->
	<div class="space-y-6 max-w-xl">
		<div
			class="inline-flex items-center gap-2 font-mono-meta text-[11px] uppercase tracking-[0.16em] text-[var(--mute)] border border-[var(--line)] px-3 py-1 rounded-sm"
		>
			<span class="w-1.5 h-1.5 bg-[var(--v)] rotate-45 inline-block" aria-hidden="true"></span>
			<span>Checkpoint Archive // Interactive Preview</span>
		</div>

		<h1 class="font-display text-[clamp(3.25rem,7.8vw,6.8rem)] tracking-tight">
			<span class="hero-line" style="animation-delay: 0s;">Every game.</span>
			<span class="hero-line" style="animation-delay: 0.14s;">Every story.</span>
			<span class="hero-line text-[var(--v)]" style="animation-delay: 0.28s;">Your checkpoint.</span>
		</h1>

		<p class="text-xl sm:text-2xl text-[var(--mute)] max-w-md leading-snug">
			Never lose your place. Resume any story weeks later without spoilers or wikis.
		</p>

		<div class="flex flex-wrap items-center gap-4 pt-2">
			<a href="#spoilers" onclick={scrollToSpoilers} class="btn-chamfer text-sm sm:text-base">
				Try the spoiler shield
			</a>
			<a
				href="#journey"
				onclick={scrollToJourney}
				class="link-underline text-sm sm:text-base font-semibold py-2"
			>
				Explore your journey
			</a>
		</div>
	</div>

	<!-- Right Architectural Save-File Console -->
	<div
		bind:this={stageEl}
		role="region"
		aria-label="Sample save archive stage"
		onpointermove={handlePointerMove}
		onpointerenter={() => (isHeld = true)}
		onpointerleave={handlePointerLeave}
		class="relative flex flex-col border border-[var(--line)] bg-[var(--surface)] shadow-[0_24px_60px_-28px_rgba(0,0,0,0.45)] overflow-hidden"
	>
		<!-- Viewport Header Strip -->
		<div
			class="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--line)] bg-[var(--surface-elevated)] font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]"
		>
			<div class="flex items-center gap-2">
				<span class="w-2 h-2 bg-[var(--v)] inline-block" aria-hidden="true"></span>
				<span class="text-[var(--ink)] font-semibold">{activeSave.slot}</span>
				<span aria-hidden="true">/</span>
				<span>{activeSave.title}</span>
			</div>
			<span>Sample save data</span>
		</div>

		<!-- Original Layered Vector World Viewport -->
		<div class="relative aspect-[16/10] w-full overflow-hidden bg-[#0e1118]">
			{#each SAMPLE_SAVES as save, i}
				<svg
					viewBox="0 0 800 500"
					preserveAspectRatio="xMidYMid slice"
					aria-hidden="true"
					class="absolute inset-0 w-full h-full transition-opacity duration-700 {i === activeIndex
						? 'opacity-100'
						: 'opacity-0 pointer-events-none'}"
				>
					<defs>
						<linearGradient id={`sky-${save.sceneId}`} x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stop-color={save.palette.skyTop} />
							<stop offset="68%" stop-color={save.palette.skyBottom} />
							<stop offset="100%" stop-color={save.palette.horizon} />
						</linearGradient>
					</defs>

					<rect width="800" height="500" fill={`url(#sky-${save.sceneId})`} />

					<!-- Subtle architectural grid overlay -->
					<g stroke="#ffffff" stroke-opacity="0.05" stroke-width="1">
						<line x1="200" y1="0" x2="200" y2="500" />
						<line x1="400" y1="0" x2="400" y2="500" />
						<line x1="600" y1="0" x2="600" y2="500" />
						<line x1="0" y1="166" x2="800" y2="166" />
						<line x1="0" y1="333" x2="800" y2="333" />
					</g>

					{#if save.sceneId === 'watchtower'}
						<!-- Sun disc -->
						<circle
							cx="575"
							cy="145"
							r="44"
							fill={save.palette.horizon}
							opacity="0.9"
							style={`transform: translate(${pointer.x * -10}px, ${pointer.y * -6}px); transition: transform 0.35s ease-out;`}
						/>
						<!-- Distant ridge -->
						<path
							d="M-40 310 L90 220 L210 270 L360 190 L520 265 L680 205 L840 260 L840 520 L-40 520 Z"
							fill={save.palette.mid}
							opacity="0.72"
							style={`transform: translate(${pointer.x * -18}px, ${pointer.y * -10}px); transition: transform 0.35s ease-out;`}
						/>
						<!-- Foreground cliff + watchtower + traveller -->
						<g
							style={`transform: translate(${pointer.x * -30}px, ${pointer.y * -16}px); transition: transform 0.35s ease-out;`}
						>
							<path
								d="M-40 385 Q180 340 380 390 T840 365 L840 520 L-40 520 Z"
								fill={save.palette.fore}
							/>
							<!-- Watchtower silhouette -->
							<path
								d="M155 370 L165 255 L205 255 L215 370 M152 255 L218 255 L185 228 Z"
								fill={save.palette.fore}
							/>
							<rect x="177" y="268" width="16" height="18" fill={save.palette.accent} opacity="0.85" />
							<!-- Pines -->
							<polygon points="620,382 645,270 670,382" fill={save.palette.fore} />
							<polygon points="675,388 708,245 740,388" fill={save.palette.fore} />
							<!-- Lone traveller -->
							<circle cx="490" cy="348" r="6" fill={save.palette.fore} />
							<path d="M482 382 L485 356 L495 356 L498 382 Z" fill={save.palette.fore} />
						</g>
					{:else if save.sceneId === 'archipelago'}
						<circle
							cx="610"
							cy="125"
							r="38"
							fill={save.palette.horizon}
							opacity="0.92"
							style={`transform: translate(${pointer.x * -10}px, ${pointer.y * -6}px); transition: transform 0.35s ease-out;`}
						/>
						<!-- Sea stacks -->
						<path
							d="M-40 320 L110 320 L145 215 L195 215 L235 320 L540 320 L590 170 L660 170 L710 320 L840 320 L840 520 L-40 520 Z"
							fill={save.palette.mid}
							opacity="0.78"
							style={`transform: translate(${pointer.x * -18}px, ${pointer.y * -10}px); transition: transform 0.35s ease-out;`}
						/>
						<!-- Water reflection bands -->
						<g fill={save.palette.horizon} opacity="0.22">
							<rect x="550" y="340" width="120" height="3" />
							<rect x="520" y="360" width="175" height="2" />
							<rect x="565" y="382" width="95" height="2" />
						</g>
						<!-- Foreground cliffside archway -->
						<g
							style={`transform: translate(${pointer.x * -30}px, ${pointer.y * -16}px); transition: transform 0.35s ease-out;`}
						>
							<path
								d="M-40 390 Q170 375 340 410 T840 395 L840 520 L-40 520 Z"
								fill={save.palette.fore}
							/>
							<path
								d="M110 400 L110 280 L230 280 L230 400 L195 400 L195 325 Q170 302 145 325 L145 400 Z"
								fill={save.palette.fore}
							/>
							<circle cx="430" cy="378" r="6" fill={save.palette.fore} />
							<path d="M422 412 L425 386 L435 386 L438 412 Z" fill={save.palette.fore} />
						</g>
					{:else}
						<circle
							cx="540"
							cy="205"
							r="48"
							fill={save.palette.horizon}
							opacity="0.9"
							style={`transform: translate(${pointer.x * -10}px, ${pointer.y * -6}px); transition: transform 0.35s ease-out;`}
						/>
						<!-- Canyon mesas -->
						<path
							d="M-40 320 L70 320 L105 225 L235 225 L265 320 L480 320 L520 245 L680 245 L720 320 L840 320 L840 520 L-40 520 Z"
							fill={save.palette.mid}
							opacity="0.78"
							style={`transform: translate(${pointer.x * -18}px, ${pointer.y * -10}px); transition: transform 0.35s ease-out;`}
						/>
						<!-- Foreground ridge & camp -->
						<g
							style={`transform: translate(${pointer.x * -30}px, ${pointer.y * -16}px); transition: transform 0.35s ease-out;`}
						>
							<path
								d="M-40 395 Q220 365 440 405 T840 385 L840 520 L-40 520 Z"
								fill={save.palette.fore}
							/>
							<!-- Tent silhouette -->
							<polygon points="180,390 225,332 270,390" fill={save.palette.fore} />
							<polygon points="220,390 225,342 234,390" fill={save.palette.accent} opacity="0.7" />
							<!-- Rider / traveller -->
							<circle cx="515" cy="368" r="6" fill={save.palette.fore} />
							<path d="M507 402 L510 376 L520 376 L523 402 Z" fill={save.palette.fore} />
						</g>
					{/if}
				</svg>
			{/each}

			<!-- Caption & Chapter HUD -->
			<div
				class="absolute top-3 right-3 px-2.5 py-1 bg-black/55 backdrop-blur-xs text-[11px] font-mono-meta text-white/85"
			>
				Original artwork, not official game art
			</div>

			<div
				class="absolute inset-x-0 bottom-0 p-4 sm:p-5 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white flex items-end justify-between gap-4"
			>
				<div>
					<p class="font-mono-meta text-[11px] uppercase tracking-widest text-[#b9a6ff]">
						Ch. {activeSave.currentChapter} of {activeSave.totalChapters}
					</p>
					<h2 class="text-xl sm:text-2xl font-bold tracking-tight">{activeSave.chapter}</h2>
				</div>
				<button
					type="button"
					onclick={() => (previewOpen = !previewOpen)}
					class="shrink-0 font-mono-meta text-xs uppercase tracking-wider px-3 py-1.5 bg-white/10 hover:bg-[var(--v)] border border-white/25 text-white transition-colors cursor-pointer"
				>
					{previewOpen ? 'Hide recap' : 'Preview recap'}
				</button>
			</div>

			<!-- Checkpoint Recap Overlay -->
			{#if previewOpen}
				<div
					role="region"
					aria-label="Sample checkpoint recap"
					class="absolute inset-0 bg-[#0b0c11]/94 text-[#ecedf2] p-6 sm:p-8 flex flex-col justify-between z-10"
				>
					<div class="flex items-center justify-between gap-4">
						<span class="font-mono-meta text-xs uppercase tracking-widest text-[#9d80ff]">
							Simulated AI Recap // {activeSave.slot}
						</span>
						<button
							type="button"
							onclick={() => (previewOpen = false)}
							class="font-mono-meta text-xs uppercase tracking-wider text-[var(--mute)] hover:text-white border border-white/20 px-2.5 py-1 cursor-pointer"
						>
							Close
						</button>
					</div>

					<div class="space-y-3 max-w-lg">
						<h3 class="text-2xl sm:text-3xl font-bold tracking-tight">
							{activeSave.title} — {activeSave.chapter}
						</h3>
						<p class="text-base text-[#c7cad6] leading-relaxed">
							{activeSave.recapSnippet}
						</p>
					</div>

					<p class="font-mono-meta text-[11px] text-[#9a9eae]">
						Sample preview only — no account or live AI connected in Sprint 02.
					</p>
				</div>
			{/if}
		</div>

		<!-- Tactile Save-Slot Selector -->
		<div role="group" aria-label="Sample save slots" class="divide-y divide-[var(--line)]">
			{#each SAMPLE_SAVES as save, i}
				<button
					type="button"
					aria-pressed={i === activeIndex}
					onclick={() => selectSave(i)}
					class="w-full text-left px-4 sm:px-5 py-3.5 transition-colors cursor-pointer border-l-4 {i === activeIndex
						? 'bg-[var(--surface-elevated)] border-l-[var(--v)]'
						: 'bg-[var(--surface)] border-l-transparent hover:bg-[var(--surface-elevated)]/70'}"
				>
					<div class="flex items-baseline justify-between gap-4">
						<div class="flex items-baseline gap-2.5 min-w-0">
							<span class="font-mono-meta text-[11px] text-[var(--mute)] shrink-0">{save.slot}</span>
							<span class="font-bold text-base sm:text-lg truncate">{save.title}</span>
						</div>
						<span class="font-mono-meta text-xs font-semibold text-[var(--v)] shrink-0">
							{save.progress}%
						</span>
					</div>

					<!-- Segmented Chapter Progress Bar -->
					<div class="flex gap-1 my-2" aria-hidden="true">
						{#each Array.from({ length: save.totalChapters }) as _, idx}
							<span
								class="h-1 flex-1 {idx < save.currentChapter - 1
									? 'bg-[var(--ink)]'
									: idx === save.currentChapter - 1
										? 'bg-[var(--v)]'
										: 'bg-[var(--line)]'}"
							></span>
						{/each}
					</div>

					<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mute)]">
						<span class="truncate">{save.chapter}</span>
						<span class="font-mono-meta text-[11px]">
							{save.playtime} · {save.lastPlayed}
						</span>
					</div>
				</button>
			{/each}
		</div>
	</div>
</section>
