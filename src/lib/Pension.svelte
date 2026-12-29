<script>
  // Pension calculator. Details are saved as they are filled in, and the
  // forecast works from what is saved.
  import { api, attempt, money, niceDate, plural, today } from "../api.js";
  import { activeAccounts, valueAt } from "./finance.js";
  import Figure from "./Figure.svelte";
  import Key from "./Key.svelte";
  import Lines from "./Lines.svelte";
  import ResetKey from "./ResetKey.svelte";
  import { forecast, holdings, paidIn, potCharge, potGrowth, potValue, SPREAD, statePension } from "./pension.js";
  import { FULL_STATE_PENSION, monthsBetween, statePensionDate, TAX_YEAR } from "./uk.js";

  let { view, onChange, onError } = $props();

  const now = today();
  const data = $derived(view.data);
  const accounts = $derived(activeAccounts(data).filter((a) => a.kind === "pension" && a.currency === "GBP"));

  let form = $state($state.snapshot(view.data.pension) ?? {
    born: "", retire_age: 67, last_age: 90, salary: 0, tax_region: "uk", state_weekly: FULL_STATE_PENSION, state_share: 10000,
    other_income: 0, other_from_age: 67, target_income: 0, lump_first: true,
    inflation: 200, pay_growth: 200, later_growth: 300, pots: [],
  });
  let removing = $state(null);

  const plan = $derived(data.pension ? forecast(data, data.pension, now) : null);
  const saved = $derived(data.pension);
  const held = $derived(saved ? holdings(data, saved) : null);
  const ready = $derived(plan && (plan.mid.pot > 0 || statePension(saved) > 0));
  const wants = $derived(saved?.target_income > 0);
  const round = (v) => money(Math.round(v / 100) * 100).replace(/\.00$/, "");
  const pct = (v) => `${Math.round(v) / 100}%`;
  const ageText = (a) => String(Math.floor(a + 0.001));

  async function save() {
    // Keep the latest figure with the link, in case the account goes.
    for (const p of form.pots) if (p.account_id) p.value = potValue(data, p);
    await attempt(() => api.savePension($state.snapshot(form)), onChange, onError);
  }
  const blankFund = (share = 0) => ({ name: "Fund", share, charge: 50, growth: 500, shares: 0, bonds: 0, property: 0, cash: 0 });
  function addPot() {
    const a = accounts.find((x) => !form.pots.some((p) => p.account_id === x.id));
    form.pots.push({
      name: a?.name ?? "Pension", provider: "", account_id: a?.id ?? "", value: 0,
      paid_by: "salary", own: 0, employer: 0, funds: [blankFund(10000)],
    });
    save();
  }
  function addFund(pot) {
    pot.funds.push(blankFund(Math.max(0, 10000 - pot.funds.reduce((t, f) => t + f.share, 0))));
    save();
  }
  function removePot(i) {
    form.pots.splice(i, 1);
    removing = null;
    save();
  }
  // A share of pay and an amount in pounds don't mean the same number.
  function payChanged(pot) {
    pot.own = 0;
    pot.employer = 0;
  }

  const WARNINGS = {
    allowance: `More than £60,000 a year is going in, counting your employer's payments. Above that annual allowance you may owe tax, unless you have unused allowance from the last three years.`,
    taper: "On income over £200,000 your annual allowance can be lower than £60,000, down to £10,000.",
    relief: "Your own contributions are more than your pay. Tax relief stops at your yearly pay, or £3,600 if that is more.",
    early: "Most pensions can't be opened by the age you chose. The earliest is normally 55, rising to 57 from 6 April 2028. Some schemes have protected earlier ages.",
  };
  const warning = (w) => {
    const [kind, name] = [w.split(":")[0], w.slice(w.indexOf(":") + 1)];
    if (kind === "share") return `The fund shares in ${name} don't add up to 100%. The forecast uses them in proportion.`;
    if (kind === "mix") return `A fund in ${name} holds more than 100% in total. Check its shares, bonds, property and cash.`;
    return WARNINGS[kind];
  };
  const series = $derived(plan ? [["mid", "Expected growth"], ["high", "Higher growth"], ["low", "Lower growth"]].map(([k, name]) => ({
    id: `pension-${k}`, name, points: plan[k].points.map((p) => ({ x: p.age, y: p.value })),
  })) : []);
  const marks = $derived.by(() => {
    if (!plan) return [];
    const state = monthsBetween(saved.born, plan.stateFrom) / 12;
    const list = [{ x: saved.retire_age, text: `Retire at ${saved.retire_age}`, left: true }];
    if (statePension(saved) && state !== saved.retire_age) list.push({ x: state, text: "State Pension starts" });
    return list;
  });
  const ageOn = (date) => {
    const n = monthsBetween(saved.born, date);
    return `${Math.floor(n / 12)}${n % 12 ? ` and ${plural(n % 12, "month")}` : ""}`;
  };
</script>

<div>
  <h1>Pension calculator</h1>
  <p class="muted">Every figure is in today's money, so you can compare it with what things cost now. This is an estimate for planning, not financial advice.</p>
</div>

{#if ready}
  {@const m = plan.mid}
  <div class="tiles">
    <div class="tile"><span>Pension pots at {saved.retire_age}</span><strong>{round(m.pot)}</strong>
      <small class="muted">{round(plan.low.pot)} to {round(plan.high.pot)} if growth is lower or higher</small></div>
    <div class="tile">
      {#if wants}
        <span>{round(saved.target_income)} a year after tax</span>
        <strong class={m.runsOutAt ? "neg" : "pos"}>{m.runsOutAt ? `Lasts to age ${ageText(m.runsOutAt)}` : `Lasts to age ${saved.last_age}`}</strong>
        <small class="muted">The pots could pay {round(m.level)} a year to age {saved.last_age}</small>
      {:else}
        <span>Income after tax, to age {saved.last_age}</span><strong>{round(m.level)} a year</strong>
        <small class="muted">{round(m.level / 12)} a month. {round(plan.low.level)} to {round(plan.high.level)} a year if growth is lower or higher</small>
      {/if}
    </div>
    <div class="tile"><span>Tax-free cash {saved.lump_first ? "at the start" : "spread out"}</span><strong>{round(m.lump)}</strong>
      <small class="muted">{saved.lump_first ? "Not counted in the yearly income" : "Included in the yearly income"}</small></div>
    {#if statePension(saved)}
      <div class="tile"><span>State Pension from</span><strong>{niceDate(plan.stateFrom)}</strong>
        <small class="muted">Age {ageOn(plan.stateFrom)}, {round(statePension(saved))} a year{saved.state_share < 10000 ? `, counting ${pct(saved.state_share)} of it` : ""}</small></div>
    {:else}
      <div class="tile"><span>State Pension</span><strong>Left out</strong><small class="muted">This forecast relies on your own pensions</small></div>
    {/if}
  </div>

  {#if plan.warnings.length}
    <section class="card warn"><h3>Worth checking</h3><ul class="notes">{#each plan.warnings as w (w)}<li>{warning(w)}</li>{/each}</ul></section>
  {/if}

  <section class="card">
    <h3>Your pension pots by age</h3>
    <Lines {series} {marks} label="Value of your pension pots at each age, with lower, expected and higher growth" heading={(v) => `Age ${ageText(v)}`} />
    <p class="muted small">Lower and higher mean {SPREAD / 100} percentage points less or more growth every year.{saved.lump_first ? " The drop at retirement is the tax-free cash." : ""}</p>
  </section>

  <div class="two">
    <section class="card">
      <h3>Where the income comes from</h3>
      <div class="scroll"><table class="plain">
        <thead><tr><th>A year</th>{#each m.phases as p (p.age)}<th class="num">From {ageText(p.age)}</th>{/each}</tr></thead>
        <tbody>
          <tr><td>Pension pots</td>{#each m.phases as p (p.age)}<td class="num">{round(p.taken)}</td>{/each}</tr>
          {#if statePension(saved)}<tr><td>State Pension</td>{#each m.phases as p (p.age)}<td class="num">{round(p.state)}</td>{/each}</tr>{/if}
          {#if saved.other_income}<tr><td>Other pension</td>{#each m.phases as p (p.age)}<td class="num">{round(p.other)}</td>{/each}</tr>{/if}
          <tr><td>Income Tax</td>{#each m.phases as p (p.age)}<td class="num">{p.tax >= 50 ? "−" : ""}{round(p.tax)}</td>{/each}</tr>
          <tr><td><strong>After tax</strong></td>{#each m.phases as p (p.age)}<td class="num"><strong>{round(p.net)}</strong></td>{/each}</tr>
        </tbody>
      </table></div>
    </section>
    <section class="card">
      <h3>What your pensions hold now</h3>
      {#if held.total}
        <div class="share-bar" role="img" aria-label={held.parts.map((p) => `${p.name} ${Math.round((p.value / held.total) * 100)}%`).join(", ")}>
          {#each held.parts as p (p.id)}<i class="hold-{p.id}" style:flex-grow={p.value / held.total}></i>{/each}
        </div>
        <table class="plain key-table"><tbody>
          {#each held.parts as p (p.id)}<tr><td><Key id="hold-{p.id}">{p.name}</Key></td><td class="num">{round(p.value)}</td><td class="num">{Math.round((p.value / held.total) * 100)}%</td></tr>{/each}
        </tbody></table>
        <ResetKey ids={held.parts.map((p) => `hold-${p.id}`)} />
        <p class="muted small">Fund charges come to about {round(held.charge)} this year.</p>
      {:else}<p class="empty">Add what your pensions are worth to see this.</p>{/if}
    </section>
  </div>
{/if}

<section class="card" onchange={save}>
  <h3>About you</h3>
  {#if !saved?.born}<p class="note">Start with your date of birth, then add each pension below. The forecast appears as you go.</p>{/if}
  <div class="details">
    <label>Date of birth<input type="date" bind:value={form.born} max={now} /></label>
    <label>Retire at age<Figure bind:value={form.retire_age} unit="years" label="Retire at age" {onError} /></label>
    <label>Make the money last to age<Figure bind:value={form.last_age} unit="years" label="Make the money last to age" {onError} /></label>
    <label>Yearly pay before tax<Figure bind:value={form.salary} label="Yearly pay before tax" {onError} /></label>
    <label>Income Tax rates<select bind:value={form.tax_region}><option value="uk">England, Wales or N. Ireland</option><option value="scotland">Scotland</option></select></label>
    <label>Income you want a year, after tax<Figure bind:value={form.target_income} label="Income you want a year" {onError} /><small>Leave at 0 to see the most it could pay</small></label>
    <label>Tax-free cash<select bind:value={form.lump_first}><option value={true}>Take 25% when I retire</option><option value={false}>Spread it over the years</option></select></label>
    <h4>Other pension income</h4>
    <label>State Pension a week<Figure bind:value={form.state_weekly} label="State Pension a week" {onError} /><small>Use the forecast on gov.uk. The full amount is {money(FULL_STATE_PENSION)}, with 35 qualifying years{form.born ? `, from ${niceDate(statePensionDate(form.born))}` : ""}</small></label>
    <label>State Pension to count on<Figure bind:value={form.state_share} unit="%" label="State Pension to count on" {onError} /><small>50 counts half of it, and 0 leaves it out</small></label>
    <label>Other pension a year<Figure bind:value={form.other_income} label="Other pension a year" {onError} /><small>Such as a final salary pension, in today's money before tax</small></label>
    <label>Paid from age<Figure bind:value={form.other_from_age} unit="years" label="Paid from age" {onError} /></label>
    <h4>Assumptions</h4>
    <label>Inflation a year<Figure bind:value={form.inflation} unit="%" signed label="Inflation a year" {onError} /></label>
    <label>Pay rises a year<Figure bind:value={form.pay_growth} unit="%" signed label="Pay rises a year" {onError} /><small>Your contributions rise with these</small></label>
    <label>Growth once retired<Figure bind:value={form.later_growth} unit="%" signed label="Growth once retired" {onError} /><small>A year, after charges and before inflation</small></label>
  </div>
</section>

{#each form.pots as pot, i (i)}
  {@const linked = pot.account_id && accounts.find((a) => a.id === pot.account_id)}
  {@const paid = paidIn(pot, form.salary)}
  <section class="card" onchange={save}>
    <div class="card-head"><h3>{pot.name || "Pension"}</h3>
      {#if removing === i}
        <span>Remove this pension? <button class="link danger" onclick={() => removePot(i)}>Remove</button><button class="link" onclick={() => (removing = null)}>Keep</button></span>
      {:else}<button class="link danger" onclick={() => (removing = i)}>Remove</button>{/if}
    </div>
    <div class="details">
      <label>Name<input bind:value={pot.name} maxlength="60" /></label>
      <label>Provider<input bind:value={pot.provider} maxlength="60" placeholder="optional" /></label>
      {#if accounts.length}
        <label>Value comes from<select bind:value={pot.account_id}><option value="">What I type here</option>{#each accounts as a (a.id)}<option value={a.id}>{a.name}</option>{/each}</select></label>
      {/if}
      {#if linked && valueAt(data, linked) !== null}
        <div class="field"><span>Value now</span><p><strong>{money(potValue(data, pot))}</strong><small>From your latest data entry</small></p></div>
      {:else}
        <label>Value now<Figure bind:value={pot.value} label="Value of {pot.name}" {onError} /></label>
      {/if}
      <label>Contributions are<select bind:value={pot.paid_by} onchange={() => payChanged(pot)}>
        <option value="salary">A share of full pay</option><option value="band">A share of qualifying earnings</option><option value="amount">An amount a month</option></select>
        {#if pot.paid_by === "band"}<small>Pay between £6,240 and £50,270</small>{/if}</label>
      <label>You pay in<Figure bind:value={pot.own} unit={pot.paid_by === "amount" ? "£" : "%"} label="You pay in" {onError} /><small>Including tax relief{pot.paid_by !== "amount" && paid.own ? `: ${money(Math.round(paid.own))} a month` : ""}</small></label>
      <label>Your employer pays in<Figure bind:value={pot.employer} unit={pot.paid_by === "amount" ? "£" : "%"} label="Your employer pays in" {onError} />{#if pot.paid_by !== "amount" && paid.employer}<small>{money(Math.round(paid.employer))} a month</small>{/if}</label>
    </div>
    <div class="scroll"><table class="plain funds">
      <thead><tr><th>Fund</th><th>Share of pot</th><th>Yearly charge</th><th>Yearly growth</th><th>Shares</th><th>Bonds</th><th>Property</th><th>Cash</th><th></th></tr></thead>
      <tbody>
        {#each pot.funds as f, k (k)}
          <tr>
            <td class="name"><input aria-label="Fund name" bind:value={f.name} maxlength="80" /></td>
            {#each [["share", "Share of pot"], ["charge", "Yearly charge"], ["growth", "Yearly growth"], ["shares", "Shares"], ["bonds", "Bonds"], ["property", "Property"], ["cash", "Cash"]] as [key, label] (key)}
              <td><Figure bind:value={f[key]} unit="%" signed={key === "growth"} label="{label}, {f.name}" {onError} /></td>
            {/each}
            <td class="row-actions"><button class="link danger" onclick={() => (pot.funds.splice(k, 1), save())}>Remove</button></td>
          </tr>
        {/each}
      </tbody>
    </table></div>
    <div class="row-form"><button onclick={() => addFund(pot)}>Add a fund</button>
      <span class="muted small">Together: {pct(potGrowth(pot))} growth less {pct(potCharge(pot))} charges. Growth is your guess, before inflation. The last four columns are on the fund's factsheet.</span></div>
  </section>
{/each}

<div><button class={form.pots.length ? "" : "primary"} onclick={addPot}>{form.pots.length ? "Add another pension" : "Add a pension"}</button></div>

<section class="card">
  <h3>How this is worked out</h3>
  <ul class="notes small">
    <li>Tax and pension rules are those for {TAX_YEAR}, and are assumed to keep up with prices. This app is offline, so they only change when you update it.</li>
    <li>The income is the same every year after tax, rises with inflation, and uses the pots up at the age you chose.</li>
    <li>Tax-free cash is 25% of your pots, up to £268,275. Income Tax on other income, such as pay or rent, is left out.</li>
    <li>State Pension age follows current law. It is reviewed from time to time.</li>
  </ul>
</section>
