<script>
  // The app's own colour picker. The computer's one can't be told where to open,
  // so it could cover the graph. This one hangs below the square that was
  // clicked, and keys sit below their graphs.
  import { onMount } from "svelte";
  import { hexToHsv, hsvToHex, parseHex } from "./colours.js";

  /** anchor: what was clicked. onpreview runs while a slider moves, onpick when a colour is settled on. */
  let { anchor, value, name, onpreview, onpick, onclose } = $props();

  let box, first;
  // How far to the left it has to move to stay inside the window.
  const WIDTH = 290;
  // svelte-ignore state_referenced_locally
  const shift = Math.max(0, anchor.getBoundingClientRect().left + WIDTH + 2 - document.documentElement.clientWidth);
  // Kept as three numbers, as a hex colour forgets the hue of black and greys.
  // svelte-ignore state_referenced_locally
  let [h, s, v] = $state(hexToHsv(value));
  const hex = $derived(hsvToHex(h, s, v));

  onMount(() => {
    first.focus({ preventScroll: true });
    box.scrollIntoView({ block: "nearest" });
  });

  function typed(e) {
    const next = parseHex(e.currentTarget.value);
    if (next) {
      [h, s, v] = hexToHsv(next);
      onpick(next);
    } else e.currentTarget.value = hex;
  }
</script>

<svelte:window
  onpointerdown={(e) => box.parentElement.contains(e.target) || onclose()}
  onkeydown={(e) => e.key === "Escape" && onclose()} />

<div class="picker" role="dialog" aria-label="Colour for {name}" bind:this={box} style:width="{WIDTH}px" style:--shift="{shift}px"
  style:--strong={hsvToHex(h, 100, v)} style:--weak={hsvToHex(h, 0, v)} style:--bright={hsvToHex(h, s, 100)}>
  <label>Colour <input class="hue" type="range" min="0" max="359" bind:this={first} bind:value={h} oninput={() => onpreview(hex)} onchange={() => onpick(hex)} /></label>
  <label>Strength <input class="strength" type="range" min="0" max="100" bind:value={s} oninput={() => onpreview(hex)} onchange={() => onpick(hex)} /></label>
  <label>Brightness <input class="brightness" type="range" min="0" max="100" bind:value={v} oninput={() => onpreview(hex)} onchange={() => onpick(hex)} /></label>
  <div class="picker-foot">
    <input class="hex" value={hex} maxlength="7" spellcheck="false" aria-label="Colour code" onchange={typed} />
    <button onclick={onclose}>Done</button>
  </div>
</div>
