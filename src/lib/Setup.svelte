<script>
  import { api, attempt, today } from "../api.js";
  import { trackedAccounts } from "./finance.js";
  import AccountTypes from "./AccountTypes.svelte";
  import CashflowEditor from "./CashflowEditor.svelte";
  import CheckInPlan from "./CheckInPlan.svelte";
  import ExtraTabs from "./ExtraTabs.svelte";
  import ScheduleEditor from "./ScheduleEditor.svelte";
  import SpendingStep from "./SpendingStep.svelte";

  let { view, onChange, onError, onDone } = $props();

  let step = $state(1);
  let declined = $state([]);
  const STEPS = ["Cashflow", "Accounts", "Schedule", "Spending"];
  const ready = $derived(trackedAccounts(view.data).length > 0);

  function go(n) {
    step = n;
    window.scrollTo(0, 0);
  }
  async function finish() {
    if (await attempt(() => api.updateSettings({ ...view.data.settings, setup_completed_on: today() }), onChange, onError)) onDone();
  }
</script>

<div class="page">
  <ol class="trail" aria-label="Setup steps">
    {#each STEPS as s, i}
      <li class:done={step > i + 1} class:here={step === i + 1} aria-current={step === i + 1 ? "step" : undefined}>
        <button onclick={() => go(i + 1)} disabled={i > 0 && !ready}><b>{i + 1}</b>{s}</button>
      </li>
    {/each}
  </ol>

  {#if step === 1}
    <h1>Draw your cashflow</h1>
    <p class="lead">Start with your accounts, then add what comes in, what goes out and what moves between them in a normal month. You can change any of it later.</p>
    <CashflowEditor {view} {onChange} {onError} />
    <ExtraTabs {view} bind:declined {onChange} {onError} />
    <section class="card">
      <h3>When will you enter data?</h3>
      <CheckInPlan {view} {onChange} {onError} currency />
    </section>
  {:else if step === 2}
    <h1>Describe your accounts</h1>
    <p class="lead">The type decides how an account appears on the dashboard. For investments, recording what you put in lets the app work out your return.</p>
    <AccountTypes {view} {onChange} {onError} />
    <ExtraTabs {view} bind:declined {onChange} {onError} />
    <p class="muted">Tick <strong>Schedule</strong> for accounts that pay and bills go through. You'll add the dates next.</p>
  {:else if step === 3}
    <h1>Plan the month</h1>
    <p class="lead">Add the dates money arrives in and leaves your main accounts, including subscriptions. You can skip this and come back to it.</p>
    <ScheduleEditor {view} {onChange} {onError} />
  {:else}
    <SpendingStep {view} {onChange} {onError} />
  {/if}

  <div class="step-nav">
    {#if step > 1}<button onclick={() => go(step - 1)}>Back</button>{/if}
    {#if !ready}<span class="muted">Add at least one tracked account to continue.</span>{/if}
    {#if step < STEPS.length}<button class="primary" disabled={!ready} onclick={() => go(step + 1)}>Next: {STEPS[step]}</button>
    {:else}<button class="primary" disabled={!ready} onclick={finish}>Finish and open the dashboard</button>{/if}
  </div>
</div>
