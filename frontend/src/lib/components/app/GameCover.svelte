<script>
	/** @type {{game:import('#lib/api.js').GameSummary, eager?:boolean}} */
	let { game, eager = false } = $props();
	let failed = $state(false);
	$effect(() => {
		game.id;
		game.cover_url;
		failed = false;
	});
</script>

<div class="cover">
	{#if !failed && (game.cover_url || game.cover_url_2x)}
		<img
			src={game.cover_url || game.cover_url_2x}
			srcset={game.cover_url && game.cover_url_2x
				? game.cover_url + ' 1x, ' + game.cover_url_2x + ' 2x'
				: undefined}
			alt=""
			loading={eager ? 'eager' : 'lazy'}
			onerror={() => (failed = true)}
			class="cover-spring"
		/>
	{:else}
		<span aria-hidden="true">{game.name}</span>
	{/if}
</div>

<style>
	.cover {
		width: 100%;
		aspect-ratio: 3/4;
		overflow: hidden;
		border-radius: 7px;
		background: var(--surface-elevated);
		position: relative;
		box-shadow: 0 5px 13px -7px #0005;
		isolation: isolate;
		container-type: inline-size;
	}
	.cover:after {
		position: absolute;
		inset: 0;
		border: 1px solid #80808030;
		border-radius: inherit;
		content: '';
		pointer-events: none;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	span {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: flex-end;
		padding: 10%;
		color: var(--ink);
		font-size: 11cqw;
		line-height: 1.05;
		letter-spacing: -0.05em;
		font-weight: 610;
		overflow-wrap: anywhere;
		background: repeating-linear-gradient(
				145deg,
				transparent 0 13px,
				var(--line) 14px,
				transparent 15px
			)
			top/100% 44% no-repeat;
	}
</style>
