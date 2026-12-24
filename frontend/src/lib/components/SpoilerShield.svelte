<script>
	import { onMount } from 'svelte';
	import { SPOILER_QUESTIONS, SPOILER_STORY } from '#lib/data/landing.js';

	let checkpoint = $state(2);
	let questionIndex = $state(0);
	let typedLength = $state(0);
	let userInteracted = $state(false);
	let reducedMotion = $state(false);

	const fullAnswer = $derived(SPOILER_QUESTIONS[questionIndex].answer(checkpoint));
	const visibleAnswer = $derived(reducedMotion ? fullAnswer : fullAnswer.slice(0, typedLength));

	/**
	 * @param {number} index
	 */
	function selectQuestion(index) {
		userInteracted = true;
		questionIndex = index;
	}

	/**
	 * @param {Event} event
	 */
	function handleSliderInput(event) {
		userInteracted = true;
		const target = /** @type {HTMLInputElement} */ (event.currentTarget);
		checkpoint = Number(target.value);
	}

	$effect(() => {
		const targetLength = fullAnswer.length;
		if (reducedMotion) {
			typedLength = targetLength;
			return;
		}

		typedLength = 0;
		const timer = setInterval(() => {
			typedLength += 2;
			if (typedLength >= targetLength) {
				typedLength = targetLength;
				clearInterval(timer);
			}
		}, 20);

		return () => clearInterval(timer);
	});

	onMount(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		reducedMotion = media.matches;

		const onMotionChange = (/** @type {MediaQueryListEvent} */ e) => {
			reducedMotion = e.matches;
		};
		media.addEventListener('change', onMotionChange);

		const cycle = setInterval(() => {
			if (!userInteracted && !reducedMotion) {
				checkpoint = (checkpoint % SPOILER_STORY.length) + 1;
			}
		}, 3400);

		return () => {
			clearInterval(cycle);
			media.removeEventListener('change', onMotionChange);
		};
	});
</script>

<section id="spoilers" class="px-6 sm:px-10 lg:px-[6vw] lg:pl-[8vw] py-20 lg:py-28">
	<div class="reveal">
		<p class="font-mono-meta text-xs uppercase tracking-[0.16em] text-[var(--v)] mb-4">
			Spoiler Shield // Simulated AI Preview
		</p>
		<h2 class="font-display text-[clamp(2.6rem,7vw,6.2rem)]">
			It knows where<br />to stop talking.
		</h2>
	</div>

	<div class="reveal grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-12 lg:gap-[7vw] mt-12">
		<!-- Controls & Simulated Q&A -->
		<div class="space-y-6">
			<p class="text-[var(--mute)] text-base sm:text-lg max-w-md">
				Drag your save point through this sample story. Anything past it stays sealed—even when you
				ask.
			</p>

			<div class="p-5 border border-[var(--line)] bg-[var(--surface)] space-y-3">
				<div class="flex items-center justify-between gap-4">
					<label for="checkpoint-slider" class="font-semibold text-sm sm:text-base">
						Your checkpoint
					</label>
					<span class="font-mono-meta text-xs font-semibold text-[var(--v)]">
						Beat {checkpoint} of {SPOILER_STORY.length}
					</span>
				</div>
				<input
					id="checkpoint-slider"
					type="range"
					min="1"
					max={SPOILER_STORY.length}
					value={checkpoint}
					oninput={handleSliderInput}
					class="w-full accent-[var(--v)] cursor-pointer"
				/>
			</div>

			<div class="space-y-2 pt-2" role="group" aria-label="Sample spoiler-aware questions">
				<p class="font-mono-meta text-[11px] uppercase tracking-wider text-[var(--mute)]">
					Ask your companion (simulated)
				</p>
				{#each SPOILER_QUESTIONS as item, i}
					<button
						type="button"
						aria-pressed={questionIndex === i}
						onclick={() => selectQuestion(i)}
						class="block text-left py-1.5 text-base sm:text-lg link-underline cursor-pointer {questionIndex === i
							? 'font-extrabold text-[var(--v)]'
							: 'font-normal text-[var(--ink)]'}"
					>
						{item.prompt}
					</button>
				{/each}
			</div>

			<div
				class="min-h-[5.5rem] border-l-[3px] border-[var(--v)] pl-4 py-1"
				aria-live={userInteracted ? 'polite' : 'off'}
			>
				<p class="font-mono-meta text-[10px] uppercase tracking-widest text-[var(--mute)] mb-1">
					Simulated AI Response
				</p>
				<p class="text-base sm:text-lg leading-relaxed">{visibleAnswer}</p>
			</div>
		</div>

		<!-- Story Beats List -->
		<ol class="list-none m-0 p-0 text-[clamp(1.2rem,2.1vw,1.85rem)] leading-snug">
			{#each SPOILER_STORY as beat, i}
				<li
					class="relative py-5 border-b border-[var(--line)] transition-colors"
				>
					<div class="flex items-baseline gap-4">
						<span class="font-mono-meta text-xs text-[var(--mute)] shrink-0">0{i + 1}</span>
						<span
							aria-hidden={i >= checkpoint}
							class="transition-all duration-500 {i < checkpoint
								? 'opacity-100 blur-0'
								: 'opacity-35 blur-[8px] select-none'}"
						>
							{i < checkpoint ? beat : 'This part is still ahead of you.'}
						</span>
					</div>
					{#if i >= checkpoint}
						<div
							aria-hidden="true"
							class="pointer-events-none absolute inset-y-4 inset-x-8 opacity-40"
							style="background: repeating-conic-gradient(var(--v) 0 25%, transparent 0 50%) 0 0 / 12px 12px;"
						></div>
					{/if}
				</li>
			{/each}
		</ol>
	</div>
</section>
