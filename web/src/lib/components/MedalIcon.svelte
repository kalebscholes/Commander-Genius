<script lang="ts">
	import { getAchievementDef } from '../achievements/catalog';

	interface Props {
		id: string;
		count?: number;
		size?: number;
		locked?: boolean;
		showTooltip?: boolean;
	}

	let { id, count = 1, size = 20, locked = false, showTooltip = true }: Props = $props();

	const def = $derived(getAchievementDef(id));
	const tier = $derived(def?.tier ?? 'bronze');
	const countSuffix = $derived(count > 1 ? ` (×${count})` : '');
	const tooltipText = $derived(
		def
			? `${def.name}${countSuffix} — ${def.description}`
			: `${id}${countSuffix}`
	);
	const compactBadge = $derived(size <= 18);
</script>

<span
	class="medal-wrap"
	class:medal-wrap--locked={locked}
	class:medal-wrap--animated={!locked}
	class:medal-wrap--gold={tier === 'gold'}
	class:medal-wrap--silver={tier === 'silver'}
	class:medal-wrap--bronze={tier === 'bronze'}
	class:medal-wrap--meme={tier === 'meme'}
	style="--medal-size: {size}px;"
	title={showTooltip ? tooltipText : undefined}
	aria-label={tooltipText}
	role="img"
>
	<svg
		class="medal-svg"
		width={size}
		height={size}
		viewBox="0 0 16 16"
		shape-rendering="crispEdges"
		aria-hidden="true"
	>
		<!-- EGA Medal Frame (beveled 16x16 retro badge) -->
		<rect x="2" y="1" width="12" height="14" class="m-border" />
		<rect x="1" y="2" width="14" height="12" class="m-border" />
		<rect x="2" y="2" width="12" height="12" class="m-bg" />
		<rect x="2" y="2" width="12" height="1" class="m-hi" />
		<rect x="2" y="2" width="1" height="12" class="m-hi" />
		<rect x="2" y="13" width="12" height="1" class="m-lo" />
		<rect x="13" y="2" width="1" height="12" class="m-lo" />

		<!-- Icon Sprite (2-frame 90s stepped pixel art) -->
		{#if id === 'yorp_chow'}
			<!-- Skull with blinking red eyes & chattering jaw -->
			<rect x="5" y="4" width="6" height="5" fill="#FFFFFF" />
			<rect x="4" y="5" width="8" height="3" fill="#FFFFFF" />
			<rect x="6" y="9" width="4" height="2" fill="#AAAAAA" class="px-hop" />
			<rect x="6" y="10" width="1" height="1" fill="#000000" class="px-hop" />
			<rect x="8" y="10" width="1" height="1" fill="#000000" class="px-hop" />
			<rect x="5" y="6" width="2" height="2" fill="#000000" />
			<rect x="9" y="6" width="2" height="2" fill="#000000" />
			<rect x="6" y="6" width="1" height="1" fill="#FF5555" class="px-f1" />
			<rect x="10" y="6" width="1" height="1" fill="#FF5555" class="px-f1" />
		{:else if id === 'mars_sprinter'}
			<!-- Crackling lightning bolt -->
			<g class="px-flash">
				<rect x="8" y="3" width="3" height="2" fill="#FFFF55" />
				<rect x="7" y="5" width="3" height="2" fill="#FFFF55" />
				<rect x="5" y="7" width="6" height="2" fill="#FFFF55" />
				<rect x="6" y="9" width="3" height="2" fill="#FFFF55" />
				<rect x="5" y="11" width="2" height="2" fill="#FFFF55" />
			</g>
			<rect x="9" y="4" width="1" height="1" fill="#FFFFFF" class="px-f1" />
			<rect x="6" y="8" width="2" height="1" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'galactic_champ'}
			<!-- Gold Trophy with twinkling corner sparkles -->
			<rect x="5" y="4" width="6" height="4" fill="#FFFF55" />
			<rect x="4" y="4" width="1" height="3" fill="#AA5500" />
			<rect x="11" y="4" width="1" height="3" fill="#AA5500" />
			<rect x="6" y="8" width="4" height="1" fill="#FFFF55" />
			<rect x="7" y="9" width="2" height="2" fill="#AA5500" />
			<rect x="5" y="11" width="6" height="2" fill="#FFFF55" />
			<rect x="6" y="5" width="1" height="2" fill="#FFFFFF" />
			<rect x="3" y="3" width="1" height="1" fill="#FFFFFF" class="px-f1" />
			<rect x="12" y="3" width="1" height="1" fill="#FFFFFF" class="px-f2" />
			<rect x="12" y="9" width="1" height="1" fill="#55FFFF" class="px-f1" />
		{:else if id === 'helmet_hair'}
			<!-- Stopwatch with ticking hand -->
			<rect x="6" y="3" width="4" height="1" fill="#FFFF55" />
			<rect x="5" y="5" width="6" height="7" fill="#55FFFF" />
			<rect x="4" y="6" width="8" height="5" fill="#55FFFF" />
			<rect x="6" y="6" width="4" height="5" fill="#000020" />
			<rect x="5" y="7" width="6" height="3" fill="#000020" />
			<rect x="7" y="8" width="2" height="1" fill="#FFFFFF" />
			<rect x="7" y="6" width="1" height="2" fill="#FF5555" class="px-f1" />
			<rect x="8" y="7" width="2" height="1" fill="#FFFF55" class="px-f2" />
		{:else if id === 'last_keen'}
			<!-- Hero Shield with pulsing emerald emblem -->
			<rect x="4" y="4" width="8" height="5" fill="#55FF55" />
			<rect x="5" y="9" width="6" height="2" fill="#55FF55" />
			<rect x="6" y="11" width="4" height="1" fill="#55FF55" />
			<rect x="7" y="12" width="2" height="1" fill="#00AA00" />
			<rect x="5" y="5" width="6" height="4" fill="#00AA00" />
			<rect x="7" y="5" width="2" height="5" fill="#FFFF55" class="px-flash" />
			<rect x="6" y="6" width="4" height="2" fill="#FFFF55" class="px-flash" />
		{:else if id === 'soda_break'}
			<!-- Fizzy soda mug with rising 2-frame steam/fizz -->
			<rect x="5" y="6" width="6" height="6" fill="#55FFFF" />
			<rect x="6" y="7" width="4" height="4" fill="#0055AA" />
			<rect x="11" y="7" width="2" height="1" fill="#55FFFF" />
			<rect x="12" y="8" width="1" height="2" fill="#55FFFF" />
			<rect x="11" y="10" width="2" height="1" fill="#55FFFF" />
			<rect x="6" y="6" width="4" height="1" fill="#FFFFFF" />
			<rect x="6" y="4" width="1" height="1" fill="#FFFFFF" class="px-f1" />
			<rect x="9" y="3" width="1" height="1" fill="#FFFFFF" class="px-f1" />
			<rect x="7" y="3" width="1" height="1" fill="#FFFFFF" class="px-f2" />
			<rect x="9" y="4" width="1" height="1" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'beat_the_clock'}
			<!-- Flickering pixel flame -->
			<rect x="6" y="7" width="4" height="5" fill="#FF5555" />
			<rect x="5" y="8" width="6" height="3" fill="#FF5555" />
			<rect x="7" y="5" width="2" height="2" fill="#FFAA00" class="px-f1" />
			<rect x="6" y="4" width="2" height="3" fill="#FFAA00" class="px-f2" />
			<rect x="8" y="4" width="1" height="2" fill="#FFFF55" class="px-f1" />
			<rect x="7" y="8" width="2" height="3" fill="#FFFF55" />
			<rect x="7" y="10" width="2" height="2" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'trigger_shy'}
			<!-- Peace Dove with 2-frame flapping wing -->
			<rect x="5" y="7" width="6" height="3" fill="#FFFFFF" />
			<rect x="10" y="6" width="2" height="2" fill="#FFFFFF" />
			<rect x="12" y="7" width="1" height="1" fill="#FFFF55" />
			<rect x="4" y="8" width="1" height="2" fill="#55FFFF" />
			<rect x="6" y="5" width="3" height="2" fill="#55FFFF" class="px-f1" />
			<rect x="5" y="4" width="2" height="1" fill="#FFFFFF" class="px-f1" />
			<rect x="6" y="8" width="3" height="2" fill="#55FFFF" class="px-f2" />
			<rect x="7" y="10" width="2" height="1" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'yorp_whisperer'}
			<!-- Gentle pulsing green Yorp heart -->
			<rect x="4" y="5" width="3" height="3" fill="#55FF55" />
			<rect x="9" y="5" width="3" height="3" fill="#55FF55" />
			<rect x="5" y="6" width="6" height="3" fill="#55FF55" />
			<rect x="6" y="9" width="4" height="2" fill="#55FF55" />
			<rect x="7" y="11" width="2" height="1" fill="#00AA00" />
			<rect x="5" y="5" width="1" height="1" fill="#FFFFFF" class="px-f1" />
			<rect x="6" y="6" width="1" height="1" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'mars_sweep'}
			<!-- Crosshair with blinking red center dot -->
			<rect x="7" y="3" width="2" height="3" fill="#FFFF55" />
			<rect x="7" y="10" width="2" height="3" fill="#FFFF55" />
			<rect x="3" y="7" width="3" height="2" fill="#FFFF55" />
			<rect x="10" y="7" width="3" height="2" fill="#FFFF55" />
			<rect x="5" y="5" width="6" height="1" fill="#FF5555" />
			<rect x="5" y="10" width="6" height="1" fill="#FF5555" />
			<rect x="5" y="5" width="1" height="6" fill="#FF5555" />
			<rect x="10" y="5" width="1" height="6" fill="#FF5555" />
			<rect x="7" y="7" width="2" height="2" fill="#FF5555" class="px-f1" />
			<rect x="7" y="7" width="2" height="2" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'not_a_scratch'}
			<!-- Sparkling cyan diamond -->
			<rect x="7" y="3" width="2" height="2" fill="#55FFFF" />
			<rect x="5" y="5" width="6" height="2" fill="#55FFFF" />
			<rect x="4" y="7" width="8" height="2" fill="#00AAAA" />
			<rect x="5" y="9" width="6" height="2" fill="#55FFFF" />
			<rect x="7" y="11" width="2" height="2" fill="#55FFFF" />
			<rect x="6" y="5" width="2" height="2" fill="#FFFFFF" class="px-f1" />
			<rect x="8" y="7" width="2" height="2" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'blaster_happy'}
			<!-- Retro raygun with pulsing plasma tip -->
			<rect x="4" y="6" width="6" height="3" fill="#FF55FF" />
			<rect x="5" y="7" width="4" height="1" fill="#FFFFFF" />
			<rect x="5" y="9" width="2" height="3" fill="#AA00AA" />
			<rect x="10" y="7" width="2" height="1" fill="#FFFF55" class="px-f1" />
			<rect x="11" y="6" width="2" height="3" fill="#55FFFF" class="px-f2" />
		{:else if id === 'sugar_rush'}
			<!-- Swirly Keen lollipop with sparkle -->
			<rect x="7" y="9" width="2" height="4" fill="#FFFFFF" />
			<rect x="5" y="4" width="6" height="5" fill="#FF55FF" />
			<rect x="6" y="3" width="4" height="7" fill="#FF55FF" />
			<rect x="6" y="5" width="4" height="1" fill="#FFFF55" class="px-f1" />
			<rect x="7" y="6" width="2" height="2" fill="#FFFFFF" class="px-f1" />
			<rect x="6" y="6" width="4" height="1" fill="#55FFFF" class="px-f2" />
			<rect x="7" y="4" width="2" height="2" fill="#FFFF55" class="px-f2" />
		{:else if id === 'high_roller'}
			<!-- Spinning / gleaming gold coin -->
			<rect x="5" y="4" width="6" height="8" fill="#FFFF55" />
			<rect x="4" y="5" width="8" height="6" fill="#FFFF55" />
			<rect x="6" y="5" width="4" height="6" fill="#AA5500" />
			<rect x="7" y="5" width="2" height="6" fill="#FFFF55" class="px-f1" />
			<rect x="7" y="6" width="2" height="4" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'pogo_express'}
			<!-- Rocket with flickering thruster -->
			<g class="px-hop">
				<rect x="7" y="3" width="2" height="2" fill="#FF5555" />
				<rect x="6" y="5" width="4" height="5" fill="#FFFFFF" />
				<rect x="7" y="6" width="2" height="2" fill="#55FFFF" />
				<rect x="4" y="8" width="2" height="2" fill="#FF5555" />
				<rect x="10" y="8" width="2" height="2" fill="#FF5555" />
			</g>
			<rect x="7" y="11" width="2" height="2" fill="#FFFF55" class="px-f1" />
			<rect x="6" y="11" width="4" height="1" fill="#FF5555" class="px-f2" />
			<rect x="7" y="12" width="2" height="1" fill="#FFFF55" class="px-f2" />
		{:else if id === 'boing_boing'}
			<!-- Bouncing Keen Pogo Stick -->
			<g class="px-hop">
				<rect x="5" y="4" width="6" height="1" fill="#FFFF55" />
				<rect x="7" y="5" width="2" height="5" fill="#55FF55" />
				<rect x="5" y="9" width="6" height="1" fill="#FF5555" />
				<rect x="7" y="10" width="2" height="2" fill="#AAAAAA" />
			</g>
		{:else if id === 'one_up_wonder'}
			<!-- Twinkling 1-UP Star -->
			<rect x="7" y="3" width="2" height="10" fill="#FFFF55" />
			<rect x="3" y="7" width="10" height="2" fill="#FFFF55" />
			<rect x="5" y="5" width="6" height="6" fill="#FFFF55" />
			<rect x="6" y="6" width="4" height="4" fill="#FFFFFF" class="px-f1" />
			<rect x="7" y="7" width="2" height="2" fill="#55FF55" class="px-f2" />
		{:else if id === 'last_helmet'}
			<!-- Keen Football Helmet with blinking warning spark -->
			<rect x="5" y="4" width="6" height="5" fill="#FFFF55" />
			<rect x="4" y="6" width="8" height="4" fill="#FFFF55" />
			<rect x="4" y="8" width="8" height="2" fill="#00AA00" />
			<rect x="9" y="9" width="3" height="2" fill="#AAAAAA" />
			<rect x="6" y="5" width="4" height="1" fill="#FFFFFF" />
			<rect x="11" y="4" width="2" height="2" fill="#FF5555" class="px-f1" />
		{:else if id === 'ship_mechanic'}
			<!-- Bean-with-Bacon Wrench with metallic shine -->
			<rect x="4" y="4" width="4" height="4" fill="#55FFFF" />
			<rect x="5" y="4" width="2" height="2" fill="#000020" />
			<rect x="7" y="7" width="2" height="2" fill="#55FFFF" />
			<rect x="8" y="8" width="2" height="2" fill="#55FFFF" />
			<rect x="9" y="9" width="3" height="3" fill="#FFFFFF" class="px-flash" />
		{:else if id === 'galaxy_hopper'}
			<!-- Ringed Planet with orbiting moon pixel -->
			<rect x="6" y="5" width="4" height="6" fill="#5555FF" />
			<rect x="5" y="6" width="6" height="4" fill="#5555FF" />
			<rect x="3" y="8" width="10" height="1" fill="#55FFFF" />
			<rect x="4" y="7" width="8" height="1" fill="#FFFF55" />
			<rect x="3" y="4" width="2" height="2" fill="#FFFFFF" class="px-f1" />
			<rect x="11" y="10" width="2" height="2" fill="#FFFFFF" class="px-f2" />
		{:else if id === 'by_the_book'}
			<!-- Sequential 1-2-3 Checklist with blinking checkmarks -->
			<rect x="4" y="3" width="8" height="10" fill="#FFFFFF" />
			<rect x="6" y="2" width="4" height="2" fill="#AA5500" />
			<rect x="5" y="5" width="2" height="1" fill="#00AA00" />
			<rect x="8" y="5" width="3" height="1" fill="#0000AA" />
			<rect x="5" y="7" width="2" height="1" fill="#00AA00" />
			<rect x="8" y="7" width="3" height="1" fill="#0000AA" />
			<rect x="5" y="9" width="2" height="1" fill="#00AA00" class="px-f1" />
			<rect x="5" y="9" width="2" height="1" fill="#55FF55" class="px-f2" />
			<rect x="8" y="9" width="3" height="1" fill="#0000AA" />
			<rect x="5" y="11" width="6" height="1" fill="#FFAA00" class="px-flash" />
		{:else if id === 'iron_keen'}
			<!-- Steel-plated armored Commander Keen helmet with flashing cyan visor -->
			<rect x="5" y="3" width="6" height="2" fill="#AAAAAA" />
			<rect x="4" y="5" width="8" height="5" fill="#AAAAAA" />
			<rect x="5" y="10" width="6" height="2" fill="#555555" />
			<rect x="7" y="3" width="2" height="7" fill="#FFFFFF" />
			<rect x="5" y="7" width="6" height="2" fill="#000020" />
			<rect x="5" y="7" width="3" height="2" fill="#55FFFF" class="px-f1" />
			<rect x="8" y="7" width="3" height="2" fill="#55FFFF" class="px-f2" />
			<rect x="3" y="4" width="1" height="1" fill="#FFFFFF" class="px-f2" />
			<rect x="12" y="10" width="1" height="1" fill="#55FFFF" class="px-f1" />
		{:else if id === 'hardcore_hero'}
			<!-- Blazing EGA crown crest with 2-frame flickering flames -->
			<rect x="4" y="4" width="2" height="2" fill="#FF5555" class="px-f1" />
			<rect x="7" y="3" width="2" height="3" fill="#FFFF55" class="px-f1" />
			<rect x="10" y="4" width="2" height="2" fill="#FF5555" class="px-f1" />
			<rect x="4" y="3" width="2" height="3" fill="#FFFF55" class="px-f2" />
			<rect x="7" y="4" width="2" height="2" fill="#FF5555" class="px-f2" />
			<rect x="10" y="3" width="2" height="3" fill="#FFFF55" class="px-f2" />
			<rect x="4" y="6" width="8" height="4" fill="#FFAA00" />
			<rect x="5" y="7" width="2" height="2" fill="#FF5555" />
			<rect x="9" y="7" width="2" height="2" fill="#FF5555" />
			<rect x="7" y="7" width="2" height="2" fill="#FFFFFF" class="px-flash" />
			<rect x="4" y="10" width="8" height="2" fill="#FFFF55" />
		{:else if id === 'deja_keen'}
			<!-- Floppy disk with 2-frame stepping rewind chevrons -->
			<rect x="4" y="3" width="7" height="1" fill="#5555FF" />
			<rect x="4" y="4" width="8" height="8" fill="#5555FF" />
			<rect x="6" y="3" width="4" height="3" fill="#AAAAAA" />
			<rect x="8" y="4" width="1" height="2" fill="#000020" />
			<rect x="5" y="7" width="6" height="4" fill="#FFFFFF" />
			<g class="px-f1">
				<rect x="6" y="8" width="1" height="1" fill="#FF55FF" />
				<rect x="7" y="7" width="1" height="3" fill="#FF55FF" />
				<rect x="9" y="8" width="1" height="1" fill="#00AAAA" />
				<rect x="10" y="7" width="1" height="3" fill="#00AAAA" />
			</g>
			<g class="px-f2">
				<rect x="5" y="8" width="1" height="1" fill="#00AAAA" />
				<rect x="6" y="7" width="1" height="3" fill="#00AAAA" />
				<rect x="8" y="8" width="1" height="1" fill="#FF55FF" />
				<rect x="9" y="7" width="1" height="3" fill="#FF55FF" />
			</g>
		{:else if id === 'hall_of_famer'}
			<!-- Arcade Hall of Fame golden marquee & twinkling #10/#1 star crest -->
			<rect x="4" y="3" width="8" height="2" fill="#FF5555" />
			<rect x="5" y="3" width="2" height="1" fill="#FFFF55" class="px-f1" />
			<rect x="9" y="3" width="2" height="1" fill="#FFFF55" class="px-f2" />
			<rect x="4" y="5" width="8" height="6" fill="#000020" />
			<rect x="3" y="5" width="1" height="8" fill="#55FFFF" />
			<rect x="12" y="5" width="1" height="8" fill="#55FFFF" />
			<rect x="4" y="11" width="8" height="2" fill="#AA5500" />
			<rect x="5" y="11" width="6" height="1" fill="#FFFF55" />
			<rect x="7" y="5" width="2" height="6" fill="#FFFF55" />
			<rect x="5" y="7" width="6" height="2" fill="#FFFF55" />
			<rect x="6" y="6" width="4" height="4" fill="#FFFF55" />
			<rect x="7" y="7" width="2" height="2" fill="#FFFFFF" class="px-flash" />
			<rect x="5" y="5" width="1" height="1" fill="#55FFFF" class="px-f1" />
			<rect x="10" y="9" width="1" height="1" fill="#55FFFF" class="px-f2" />
		{:else}
			<!-- Fallback star -->
			<rect x="7" y="4" width="2" height="8" fill="#FFFF55" />
			<rect x="4" y="7" width="8" height="2" fill="#FFFF55" />
		{/if}

		<!-- Periodic stepped diagonal metallic glint on unlocked Gold/Silver medals -->
		{#if !locked && (tier === 'gold' || tier === 'silver')}
			<g class="px-glint">
				<rect x="3" y="3" width="2" height="1" fill="#FFFFFF" opacity="0.7" />
				<rect x="3" y="4" width="1" height="1" fill="#FFFFFF" opacity="0.7" />
			</g>
		{/if}
	</svg>

	{#if count > 1 && !locked}
		<span class="medal-count" class:medal-count--compact={compactBadge}>x{count}</span>
	{/if}
</span>

<style>
	.medal-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--medal-size, 20px);
		height: var(--medal-size, 20px);
		flex-shrink: 0;
		vertical-align: middle;
	}

	.medal-svg {
		display: block;
		image-rendering: pixelated;
	}

	/* Tier EGA palettes */
	.medal-wrap--gold .m-border {
		fill: #aa5500;
	}
	.medal-wrap--gold .m-bg {
		fill: #1a1200;
	}
	.medal-wrap--gold .m-hi {
		fill: #ffff55;
	}
	.medal-wrap--gold .m-lo {
		fill: #aa5500;
	}

	.medal-wrap--silver .m-border {
		fill: #555555;
	}
	.medal-wrap--silver .m-bg {
		fill: #081224;
	}
	.medal-wrap--silver .m-hi {
		fill: #ffffff;
	}
	.medal-wrap--silver .m-lo {
		fill: #555555;
	}

	.medal-wrap--bronze .m-border {
		fill: #552200;
	}
	.medal-wrap--bronze .m-bg {
		fill: #180a02;
	}
	.medal-wrap--bronze .m-hi {
		fill: #ffaa55;
	}
	.medal-wrap--bronze .m-lo {
		fill: #552200;
	}

	.medal-wrap--meme .m-border {
		fill: #aa00aa;
	}
	.medal-wrap--meme .m-bg {
		fill: #16001a;
	}
	.medal-wrap--meme .m-hi {
		fill: #ff55ff;
	}
	.medal-wrap--meme .m-lo {
		fill: #aa0000;
	}

	.medal-wrap--locked {
		filter: grayscale(1) brightness(0.45);
		opacity: 0.72;
	}

	/* Stepped 90s pixel-art animations (pure steps(1) frame swaps) */
	.medal-wrap--animated .px-f1 {
		animation: keen-frame-a 0.9s steps(1, end) infinite;
	}

	.medal-wrap--animated .px-f2 {
		animation: keen-frame-b 0.9s steps(1, end) infinite;
	}

	.medal-wrap--animated .px-hop {
		animation: keen-hop 0.8s steps(1, end) infinite;
	}

	.medal-wrap--animated .px-flash {
		animation: keen-flash 1.1s steps(1, end) infinite;
	}

	.medal-wrap--animated .px-glint {
		animation: keen-glint 3.2s steps(1, end) infinite;
	}

	@keyframes keen-frame-a {
		0%,
		49.9% {
			opacity: 1;
		}
		50%,
		100% {
			opacity: 0;
		}
	}

	@keyframes keen-frame-b {
		0%,
		49.9% {
			opacity: 0;
		}
		50%,
		100% {
			opacity: 1;
		}
	}

	@keyframes keen-hop {
		0%,
		49.9% {
			transform: translateY(0);
		}
		50%,
		100% {
			transform: translateY(-1px);
		}
	}

	@keyframes keen-flash {
		0%,
		69.9% {
			filter: brightness(1);
		}
		70%,
		100% {
			filter: brightness(1.35);
		}
	}

	@keyframes keen-glint {
		0%,
		82% {
			opacity: 0;
			transform: translate(0, 0);
		}
		83%,
		88% {
			opacity: 1;
			transform: translate(0, 0);
		}
		89%,
		94% {
			opacity: 1;
			transform: translate(4px, 4px);
		}
		95%,
		100% {
			opacity: 1;
			transform: translate(8px, 8px);
		}
	}

	/* Repeatable stack badge (x2, x3, ...) */
	.medal-count {
		position: absolute;
		right: -5px;
		bottom: -4px;
		padding: 0 3px;
		min-width: 14px;
		height: 12px;
		line-height: 11px;
		text-align: center;
		font-family: var(--font-dos);
		font-size: 9px;
		font-weight: 700;
		color: var(--ega-yellow);
		background-color: var(--ega-black);
		border: 1px solid var(--ega-yellow);
		pointer-events: none;
		z-index: 2;
	}

	.medal-count--compact {
		right: -4px;
		bottom: -3px;
		padding: 0 2px;
		min-width: 12px;
		height: 10px;
		line-height: 9px;
		font-size: 8px;
	}

	@media (prefers-reduced-motion: reduce) {
		.medal-wrap--animated .px-f1,
		.medal-wrap--animated .px-f2,
		.medal-wrap--animated .px-hop,
		.medal-wrap--animated .px-flash,
		.medal-wrap--animated .px-glint {
			animation: none;
		}
		.medal-wrap--animated .px-f2,
		.medal-wrap--animated .px-glint {
			opacity: 0;
		}
	}
</style>
