<script>
  let { strength } = $props();
  const labels = ["Very weak", "Weak", "Fair", "Strong", "Very strong"];
</script>

{#if strength}
  <div class="strength">
    <div class="meter">
      {#each [0, 1, 2, 3] as i}
        <span class:on={strength.score > i} class:good={strength.acceptable}></span>
      {/each}
    </div>
    <span class:ok={strength.acceptable}>{labels[strength.score]}{strength.acceptable ? "" : ", not accepted yet"}</span>
    {#if strength.warning}<div class="hint">{strength.warning}</div>{/if}
    {#each strength.suggestions as s}<div class="hint">{s}</div>{/each}
  </div>
{/if}
