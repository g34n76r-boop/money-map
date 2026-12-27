<script>
  // The calculator for every loan that isn't a mortgage: a summary of them all,
  // then the figures and details of the one picked.
  import { api, errText, money, today } from "../api.js";
  import LoanDetails from "./LoanDetails.svelte";
  import { freeLoanAccounts, loanPlan, newLoan, owed } from "./mortgage.js";

  let { view, onChange, onError } = $props();

  const now = today();
  const data = $derived(view.data);
  // svelte-ignore state_referenced_locally
  let list = $state($state.snapshot(view.data.loans));
  let picked = $state(0);
  const plans = $derived(data.loans.map((l) => loanPlan(data, l, now)));
  const saved = $derived(data.loans[picked]);
  const free = $derived(freeLoanAccounts(data).filter((a) => !/mortgage/i.test(a.name)));
  const total = (value) => plans.reduce((t, p) => t + (p ? value(p) : 0), 0);
  const cash = (v) => money(Math.round(v));

  async function save() {
    // Keep the latest figure with the link, in case the account goes.
    for (const { details: m } of list) if (m.account_id) ({ balance: m.balance, date: m.balance_date } = owed(data, m));
    try {
      onChange(await api.saveLoans($state.snapshot(list)));
    } catch (err) {
      onError(errText(err));
    }
  }
  function add(account) {
    list.push(newLoan(now, "Loan", account));
    picked = list.length - 1;
    save();
  }
  function remove() {
    list.splice(picked, 1);
    picked = 0;
    save();
  }
</script>

{#snippet adders()}
  {#each free as a (a.id)}<button class={list.length ? "" : "primary"} onclick={() => add(a)}>Add {a.name}</button>{/each}
  <button class={list.length || free.length ? "" : "primary"} onclick={() => add(null)}>{free.length || list.length ? "Add another loan" : "Add a loan"}</button>
{/snippet}

<div>
  <h1>Loans calculator</h1>
  <p class="muted">An estimate for planning, for personal loans, car finance and similar. UK student loans work differently: what you repay depends on your pay, so this doesn't suit them.</p>
</div>

{#if !list.length}
  <section class="card">
    <h3>Add your loans</h3>
    <p>For each one you need the amount you owe, the interest rate and how long is left. They are on your agreement or in your lender's app.</p>
    <div class="row-form">{@render adders()}</div>
  </section>
{:else}
  {#if data.loans.length > 1}
    <section class="card">
      <h3>All your loans</h3>
      <table class="plain">
        <thead><tr><th>Loan</th><th class="num">Owed now</th><th class="num">Monthly payment</th><th class="num">Interest still to pay</th></tr></thead>
        <tbody>
          {#each data.loans as l, i (i)}
            {@const p = plans[i]}
            <tr class:editing={i === picked}>
              <td><button class="link" aria-current={i === picked ? "true" : undefined} onclick={() => (picked = i)}>{l.details.name}</button></td>
              {#if p}<td class="num">{cash(p.balance)}</td><td class="num">{cash(p.payment)}</td><td class="num">{cash(p.interestLeft)}</td>
              {:else}<td class="num muted" colspan="3">Details needed</td>{/if}
            </tr>
          {/each}
          <tr><td><strong>Total</strong></td><td class="num"><strong>{cash(total((p) => p.balance))}</strong></td><td class="num"><strong>{cash(total((p) => p.payment))}</strong></td><td class="num"><strong>{cash(total((p) => p.interestLeft))}</strong></td></tr>
        </tbody>
      </table>
    </section>
    <h2>{saved?.details.name}</h2>
  {/if}
  {#if saved && list[picked]}
    {#key picked}
      <LoanDetails {data} bind:m={list[picked].details} bind:loan={list[picked]} saved={saved.details} plan={plans[picked]} onSave={save} onRemove={remove} {onError} />
    {/key}
  {/if}
  <div class="row-form">{@render adders()}</div>
{/if}
