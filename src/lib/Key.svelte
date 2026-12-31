<script>
  // One entry in a chart's key. Clicking it opens the colour picker, and the
  // chart follows the picker until a colour is settled on, which is then saved.
  import { getContext } from "svelte";
  import ColourPicker from "./ColourPicker.svelte";
  import { BASES, colourOf } from "./colours.js";
  import { theme } from "./theme.svelte.js";

  /** id: from colours.js. base: the colour it starts from, for ids not listed there.
   *  fixed: the colour can't be changed. */
  let { id, base = BASES[id], shape = "", fixed = false, children } = $props();

  const colours = getContext("colours");
  let button;
  let open = $state(false);
  const value = $derived.by(() => {
    void theme.dark; // the starting colours differ between light and dark mode
    return colours.chosen.get(id) ?? getComputedStyle(document.documentElement).getPropertyValue(base).trim();
  });

  function close() {
    open = false;
    button.focus({ preventScroll: true });
  }
</script>

{#snippet entry()}<i class="key {shape}" style:--slice={colourOf(id, base)}></i><span>{@render children()}</span>{/snippet}

<span class="pick" class:fixed>
  {#if fixed}{@render entry()}{:else}
    <button type="button" title="Change this colour" aria-expanded={open} bind:this={button} onclick={() => (open = !open)}>{@render entry()}</button>
  {/if}
  {#if open}
    <ColourPicker anchor={button} {value} name={button.innerText} onpreview={(c) => colours.preview(id, c)} onpick={(c) => colours.save(id, c)} onclose={close} />
  {/if}
</span>
