<script>
  // This month's non-essential spending in a sentence.
  import { money } from "../api.js";
  import { spendingByCategory } from "./finance.js";

  let { data, today } = $props();
  const cur = $derived(data.settings.default_currency);
  const target = $derived(data.settings.spending_target);
  const spent = $derived(spendingByCategory(data, "month", today).total);
</script>

<strong>{money(spent, cur)}</strong> spent this month{#if !target}. Set a monthly target on the Spending tab.{:else if spent > target}, <span class="neg">{money(spent - target, cur)} over your target</span>.{:else}, with {money(target - spent, cur)} left before your target of {money(target, cur)}.{/if}
