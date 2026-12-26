<script>
  // Mortgage calculator. Details are saved as they are filled in, and the
  // figures work from what is saved.
  import { api, errText, today } from "../api.js";
  import LoanDetails from "./LoanDetails.svelte";
  import { blankLoan, freeLoanAccounts, mortgagePlan, owed } from "./mortgage.js";

  let { view, onChange, onError } = $props();

  const now = today();
  const data = $derived(view.data);
  // svelte-ignore state_referenced_locally
  let list = $state($state.snapshot(view.data.mortgages));
  let picked = $state(0);
  const saved = $derived(data.mortgages[picked]);
  const plan = $derived(saved?.rate ? mortgagePlan(data, saved, now) : null);

  async function save() {
    // Keep the latest figure with the link, in case the account goes.
    for (const x of list) if (x.account_id) ({ balance: x.balance, date: x.balance_date } = owed(data, x));
    try {
      onChange(await api.saveMortgages($state.snapshot(list)));
    } catch (err) {
      onError(errText(err));
    }
  }
  function add() {
    const free = freeLoanAccounts(data);
    list.push(blankLoan(now, "Mortgage", free.find((a) => /mortgage/i.test(a.name)) ?? free[0], 25));
    picked = list.length - 1;
    save();
  }
  function remove() {
    list.splice(picked, 1);
    picked = 0;
    save();
  }
</script>

<div>
  <h1>Mortgage calculator</h1>
  <p class="muted">An estimate for planning. Your lender's own figures can differ by a little, and only they can confirm your charges.</p>
</div>

{#if list.length > 1}
  <div class="segmented" role="group" aria-label="Mortgage">
    {#each list as x, i (i)}<button class:active={i === picked} onclick={() => (picked = i)}>{x.name}</button>{/each}
  </div>
{/if}

{#if !list.length}
  <section class="card">
    <h3>Add your current mortgage</h3>
    <p>You need the amount you owe, the interest rate, when the rate ends and how long is left. They are on your yearly statement or in your lender's app.</p>
    <button class="primary" onclick={add}>Add a mortgage</button>
  </section>
{:else}
  {#key picked}
    <LoanDetails {data} bind:m={list[picked]} {saved} {plan} onSave={save} onRemove={remove} {onError} />
  {/key}
  <div><button onclick={add}>Add another mortgage</button></div>
{/if}
