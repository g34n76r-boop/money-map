<script>
  // Offers the calculators in Getting Started when the plan mentions a pension,
  // a mortgage or another loan.
  import { api, errText } from "../api.js";
  import { tabOffers } from "./finance.js";
  import Symbol from "./Symbol.svelte";

  let { view, declined = $bindable([]), onChange, onError } = $props();

  const TEXT = {
    pension: ["pension", "Pension", "You have a pension in your plan", "The Pension tab forecasts what your pots and State Pension could pay you."],
    mortgage: ["property", "Mortgage", "You have a mortgage in your plan", "The Mortgage tab works out your payments, interest and what overpaying would save."],
    loans: ["loan", "Loans", "You have a loan in your plan", "The Loans tab works out payments, interest and what overpaying would save, for car finance, personal loans and others."],
  };
  const offers = $derived(tabOffers(view.data).filter((t) => !declined.includes(t)));

  async function turnOn(tab) {
    try {
      onChange(await api.updateSettings({ ...view.data.settings, [`${tab}_tab`]: true }));
    } catch (e) {
      onError(errText(e));
    }
  }
</script>

{#each offers as tab (tab)}
  {@const [icon, name, title, text] = TEXT[tab]}
  <section class="card offer" role="status">
    <Symbol name={icon} size={28} />
    <div class="grow"><strong>{title}</strong><p class="muted">{text} You can turn it on or off later in Settings.</p></div>
    <button class="primary" onclick={() => turnOn(tab)}>Turn on the {name} tab</button>
    <button onclick={() => (declined = [...declined, tab])}>Not now</button>
  </section>
{/each}
