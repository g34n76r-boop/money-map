<script>
  import { SCENES } from "./scenes.js";
  let { tab } = $props();
  const scene = $derived(SCENES[tab] ?? SCENES.graphics);
  // What stands in front of a layer, which that layer must not show through.
  const front = (i) => scene.slice(i + 1).filter((layer) => !layer.over).flatMap((layer) => layer.on);
</script>

{#snippet shape(s, colour)}
  {#if s.l}<path fill="none" stroke={colour} stroke-width={s.w} stroke-dasharray={s.dash} stroke-linecap={s.dash ? "butt" : "round"} stroke-linejoin="round" d={s.l} />{:else}<path fill={colour} d={s} />{/if}
{/snippet}

<!-- In a short window the bottom is cut off, never the top. -->
<svg class="tab-picture" viewBox="0 0 206 264" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
  {#each scene as { on, cut = [], a, b = 0, y1 = 42, y2 = 262, clip }, i}
    <linearGradient id="picture-fade-{i}" x1="0" {y1} x2="0" {y2} gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="currentColor" stop-opacity={a} /><stop offset="1" stop-color="currentColor" stop-opacity={b} /></linearGradient>
    <mask id="picture-mask-{i}" maskUnits="userSpaceOnUse" x="0" y="0" width="206" height="264">
      {#each on as s}{@render shape(s, "#fff")}{/each}
      {#each [...cut, ...front(i)] as s}{@render shape(s, "#000")}{/each}
    </mask>
    {#if clip}<clipPath id="picture-clip-{i}"><path d={clip} /></clipPath>{/if}
    <g clip-path={clip && `url(#picture-clip-${i})`}><path fill="url(#picture-fade-{i})" mask="url(#picture-mask-{i})" d="M0 0h206v264H0z" /></g>
  {/each}
</svg>
