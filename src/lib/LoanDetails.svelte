<script>
  // The figures and form for one mortgage or other loan. `m` is the draft being
  // edited, `saved` is what the figures work from, and `loan` is the loan that
  // `m` belongs to when it isn't a mortgage.
  import { money, niceDate, plural, today } from "../api.js";
  import { activeAccounts } from "./finance.js";
  import Figure from "./Figure.svelte";
  import Lines from "./Lines.svelte";
  import { byYear, laterPayments, LOAN_FREE_OVERPAYMENT, owed } from "./mortgage.js";
  import { addMonths, monthsBetween } from "./uk.js";

  let { data, m = $bindable(), loan = $bindable(null), saved, plan, onSave, onRemove, onError } = $props();

  const now = today();
  const accounts = $derived(activeAccounts(data).filter((a) => a.kind === "loan" && a.currency === "GBP"));
  let removing = $state(false);
  let table = $state(false);
  const from = $derived(owed(data, m));
  const linked = $derived(!!m.account_id && data.entries.some((e) => e.account_id === m.account_id));
  const left = $derived(Math.max(0, monthsBetween(now, m.end_date)));
  const round = (v) => money(Math.round(v / 100) * 100).replace(/\.00$/, "");
  const cash = (v) => money(Math.round(v));
  const pct = (v) => `${Math.round(v) / 100}%`;
  const span = (n) => [Math.floor(n / 12) && plural(Math.floor(n / 12), "year"), n % 12 && plural(n % 12, "month")].filter(Boolean).join(" and ") || "0 months";

  const year = (r) => +r.date.slice(0, 4) + (+r.date.slice(5, 7) - 1) / 12;
  const line = (rows) => rows.slice(plan.started).map((r) => ({ x: year(r), y: r.balance }));
  const series = $derived(plan ? [
    { id: "loan-now", name: "As it is now", points: line(plan.usual.rows) },
    ...(plan.over ? [{ id: "loan-over", name: "With overpayments", points: line(plan.over.rows) }] : []),
  ] : []);
  const marks = $derived(plan?.later ? [{ x: year({ date: plan.later.date }), text: `Rate changes to ${pct(saved.later_rate)}` }] : []);
  const shown = $derived(plan ? (plan.over ?? plan.usual) : null);
  const years = $derived(shown ? byYear(shown.rows.slice(plan.started)) : []);
  // A lender's figure within a pound or so is only rounding. Car finance often
  // has one payment fewer before the balloon, so allow for that.
  const slack = $derived(loan && saved.kind === "part" ? plan?.payment * 0.03 : 200);
  const gap = $derived(plan && saved.payment ? saved.payment - plan.payment : 0);
  const month = (v) => new Date(Date.UTC(Math.floor(v + 0.001), Math.round((v % 1) * 12) % 12)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
</script>

{#if plan}
  <div class="tiles">
    <div class="tile"><span>Monthly payment</span><strong>{cash(plan.payment)}</strong>
      <small class="muted">{#if plan.later}{cash(plan.later.payment)} from {niceDate(plan.later.date)}{:else}At {pct(plan.rate)}, to the end{/if}</small></div>
    <div class="tile"><span>Owed now</span><strong>{round(plan.balance)}</strong>
      <small class="muted">{plan.ltv ? `${Math.round(plan.ltv * 100)}% of the property's value` : plan.started ? "Worked out from the last balance" : `On ${niceDate(plan.date)}`}</small></div>
    <div class="tile"><span>Interest still to pay</span><strong>{round(plan.interestLeft)}</strong>
      <small class="muted">If you don't overpay</small></div>
    <div class="tile"><span>{plan.usual.left > 0.5 ? "Still owed at the end" : "Paid off"}</span>
      <strong>{plan.usual.left > 0.5 ? round(plan.usual.left) : month(year(plan.usual.rows.at(-1)))}</strong>
      <small class="muted">{plan.usual.left > 0.5 ? `Due in ${month(year(plan.usual.rows.at(-1)))}` : `In ${span(Math.max(0, plan.usual.months - plan.started))}`}</small></div>
  </div>
  {#if Math.abs(gap) > slack}
    <p class="note">Your lender collects {cash(saved.payment)}, which is {cash(Math.abs(gap))} {gap > 0 ? "more" : "less"} than these details give. Check the balance, rate and time left.{gap > 0 ? " It may also include insurance or an overpayment." : ""}</p>
  {/if}
  {#if plan.saved}
    <section class="card"><h3>What overpaying does</h3>
      <p class="lead">You would pay <strong class="pos">{round(plan.saved.interest)} less interest</strong>{#if plan.saved.months > 0}{" "}and finish <strong class="pos">{span(plan.saved.months)} sooner</strong>, in {month(year(plan.over.rows.at(-1)))}{:else if plan.over.left > 0.5}{" "}and owe {round(plan.over.left)} at the end{/if}.</p>
      {#if plan.saved.charge > 0}<p class="note">Some of this is over {loan ? `${round(LOAN_FREE_OVERPAYMENT)} a year` : `your ${pct(saved.overpay_allowance)} yearly allowance`}, so your lender could charge about {round(plan.saved.charge)}. That isn't taken off the saving above.</p>{/if}
      <p class="muted small">This assumes your payments stay the same. Some lenders lower them instead, so ask yours to shorten the term.{loan ? " Paying the whole loan off early can cost up to two months' interest." : ""}</p>
    </section>
  {/if}
  <section class="card">
    <h3>What you will owe</h3>
    <Lines {series} {marks} label="Amount still owed each month{plan.over ? ', with and without overpayments' : ''}" heading={month} />
  </section>
  <div class="two">
    {#if plan.later}
      <section class="card"><h3>If the rate is different in {niceDate(plan.later.date).slice(-8)}</h3>
        <table class="plain"><thead><tr><th>New rate</th><th class="num">Monthly payment</th><th class="num">Change from now</th></tr></thead><tbody>
          {#each laterPayments(saved, plan) as r (r.rate)}
            <tr><td>{pct(r.rate)}{#if r.rate === saved.later_rate}<span class="tag">what you expect</span>{/if}</td><td class="num">{cash(r.payment)}</td>
              <td class="num">{r.payment >= plan.payment ? "+" : "−"}{cash(Math.abs(r.payment - plan.payment))}</td></tr>
          {/each}
        </tbody></table>
      </section>
    {/if}
    <section class="card">
      <div class="card-head"><h3>Year by year{plan.over ? ", with overpayments" : ""}</h3><button class="link" onclick={() => (table = !table)}>{table ? "Show less" : "Show all"}</button></div>
      <table class="plain"><thead><tr><th>Year</th><th class="num">Interest</th><th class="num">Paid off</th><th class="num">Left to pay</th></tr></thead><tbody>
        {#each table ? years : years.slice(0, 5) as y (y.year)}<tr><td>{y.year}</td><td class="num">{round(y.interest)}</td><td class="num">{round(y.repaid)}</td><td class="num">{round(y.balance)}</td></tr>{/each}
      </tbody></table>
    </section>
  </div>
{/if}

<section class="card" onchange={onSave}>
  <div class="card-head"><h3>Your current loan</h3>
    {#if removing}
      <span>{loan ? "Remove this loan?" : "Remove this mortgage?"} <button class="link danger" onclick={() => ((removing = false), onRemove())}>Remove</button><button class="link" onclick={() => (removing = false)}>Keep</button></span>
    {:else}<button class="link danger" onclick={() => (removing = true)}>Remove</button>{/if}
  </div>
  {#if !plan}<p class="note">{left > 0 && from.balance && !loan ? "Add the interest rate to see your payments." : left > 0 ? `Fill in the amount you owe${loan ? ", the interest rate and the time left" : " and the interest rate"} to see your payments.` : "Fill in how long is left to see your payments."}</p>{/if}
  <div class="details">
    <label>Name<input bind:value={m.name} maxlength="60" /></label>
    <label>Lender<input bind:value={m.lender} maxlength="60" placeholder="optional" /></label>
    {#if accounts.length}
      <label>Balance comes from<select bind:value={m.account_id}><option value="">What I type here</option>{#each accounts as a (a.id)}<option value={a.id}>{a.name}</option>{/each}</select></label>
    {/if}
    {#if linked}
      <div class="field"><span>Amount owed</span><p><strong>{money(from.balance)}</strong><small>From your data entry on {niceDate(from.date)}</small></p></div>
    {:else}
      <label>Amount owed<Figure bind:value={m.balance} label="Amount owed" {onError} /></label>
      <label>On this date<input type="date" bind:value={m.balance_date} max={now} required /><small>The app counts the payments since then</small></label>
    {/if}
    <label>Type<select bind:value={m.kind}><option value="repayment">Repayment</option><option value="part">{loan ? "Balloon payment at the end (PCP)" : "Part and part"}</option><option value="interest">Interest-only</option></select></label>
    {#if m.kind === "part"}<label>{loan ? "Final balloon payment" : "Interest-only part"}<Figure bind:value={m.interest_only} label={loan ? "Final balloon payment" : "Interest-only part"} {onError} /></label>{/if}
    <div class="field"><span>Time left</span>
      <span class="unit"><input inputmode="numeric" aria-label="Years left" value={Math.floor(left / 12)} onchange={(e) => (m.end_date = addMonths(now, Math.min(60, Math.max(0, parseInt(e.currentTarget.value) || 0)) * 12 + (left % 12)))} />years
        <input inputmode="numeric" aria-label="Months left" value={left % 12} onchange={(e) => (m.end_date = addMonths(now, Math.floor(left / 12) * 12 + Math.min(11, Math.max(0, parseInt(e.currentTarget.value) || 0))))} />months</span>
      <small>Ends {niceDate(m.end_date)}</small></div>
    <label>Interest rate{loan ? "" : " now"}<Figure bind:value={m.rate} unit="%" label="Interest rate" {onError} />{#if loan}<small>0 if it is interest-free</small>{/if}</label>
    {#if loan}<label>That rate is<select bind:value={loan.apr}><option value={true}>The APR</option><option value={false}>A plain yearly rate</option></select></label>
    {:else}<label>This rate ends on<input type="date" bind:value={m.rate_until} /><small>Leave empty if it doesn't</small></label>
    {#if m.rate_until}<label>Rate you expect after that<Figure bind:value={m.later_rate} unit="%" label="Rate you expect after that" {onError} /></label>{/if}{/if}
    <label>Lender's monthly payment<Figure bind:value={m.payment} label="Lender's monthly payment" {onError} /><small>Optional, to check these details</small></label>
    {#if !loan}<label>Property value<Figure bind:value={m.property_value} label="Property value" {onError} /><small>Optional, for loan to value</small></label>{/if}
    <h4>Overpaying</h4>
    <label>Extra each month<Figure bind:value={m.overpay_monthly} label="Extra each month" {onError} /></label>
    <label>One-off payment<Figure bind:value={m.overpay_once} label="One-off payment" {onError} /></label>
    {#if m.overpay_once}<label>Paid on<input type="date" bind:value={m.overpay_once_on} min={now} /><small>Leave empty for now</small></label>{/if}
    {#if !loan}<label>Free to overpay each year<Figure bind:value={m.overpay_allowance} unit="%" label="Free to overpay each year" {onError} /><small>Often 10% of what you owe. Check your deal</small></label>{/if}
    <label>Early repayment charge<Figure bind:value={m.early_charge} unit="%" label="Early repayment charge" {onError} /><small>{loan ? `On more than ${round(LOAN_FREE_OVERPAYMENT)} a year. Check your agreement` : "On anything above that, while the rate lasts"}</small></label>
  </div>
</section>
