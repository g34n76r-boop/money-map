<script>
  // Settings: rename, add and remove investment or spending categories. The
  // spending ones show only while the Spending tab is on.
  import { tick } from "svelte";
  import { api, attempt, plural } from "../api.js";
  import { assetCategories, categoryOf, isDebt } from "./finance.js";

  let { view, onChange, onError } = $props();

  const data = $derived(view.data);
  const lists = $derived([
    {
      kind: "asset",
      title: "Investment categories",
      note: "These make up the \"What you own\" chart. Choose each account's category in the Accounts table above. Categories without an account stay off the chart.",
      example: "New category, such as Emergency fund",
      rows: assetCategories(data).map((c) => {
        const n = data.accounts.filter((a) => !isDebt(a) && categoryOf(data, a) === c.id).length;
        return { ...c, n, used: n ? plural(n, "account") : "Not used" };
      }),
    },
    {
      kind: "treat",
      title: "Spending categories",
      note: "For non-essential spending. Income and spending names in your cashflow are changed on the Cashflow tab, under Edit plan.",
      example: "New category, such as Garden",
      rows: data.categories.filter((c) => c.kind === "treat").map((c) => {
        const n = data.expenses.filter((x) => x.category_id === c.id).length;
        return { ...c, n, used: n ? plural(n, "expense") : "Not used" };
      }),
    },
  ].filter((l) => l.kind !== "treat" || data.settings.spending_tab));

  let adding = $state({ asset: "", treat: "" });
  let removing = $state(null); // id of the category being moved out of
  let moveTo = $state("");
  let moveSelect = $state();

  const run = (work) => attempt(work, onChange, onError);
  async function rename(c, kind, input) {
    if (!(await run(() => api.saveCategory({ id: c.id, name: input.value, kind })))) input.value = c.name;
  }
  async function add(e, kind) {
    e.preventDefault();
    if (await run(() => api.saveCategory({ id: "", name: adding[kind], kind }))) adding[kind] = "";
  }
  async function remove(c) {
    if (!c.n) return run(() => api.deleteCategory(c.id, ""));
    removing = c.id;
    moveTo = "";
    await tick();
    moveSelect?.focus();
  }
  async function move(e, c) {
    e.preventDefault();
    if (await run(() => api.deleteCategory(c.id, moveTo))) removing = null;
  }
</script>

<div class="categories">
  {#each lists as l (l.kind)}
    <section class="card" aria-label={l.title}>
      <h3>{l.title}</h3>
      <p class="muted small">{l.note}</p>
      <ul class="items">
        {#each l.rows as c (c.id)}
          <li>
            <input aria-label="Category name" value={c.name} maxlength="60" onchange={(e) => rename(c, l.kind, e.currentTarget)} />
            <span class="muted small used">{c.used}</span>
            {#if !c.builtIn}<button class="link danger" aria-label="Remove {c.name}" onclick={() => remove(c)}>Remove</button>{/if}
          </li>
          {#if removing === c.id}
            <li>
              <form class="row-form" onsubmit={(e) => move(e, c)}>
                <label class="inline">Move its {plural(c.n, l.kind === "asset" ? "account" : "expense")} to
                  <select bind:this={moveSelect} bind:value={moveTo} required>
                    <option value="" disabled>Choose a category</option>
                    {#each l.rows.filter((o) => o.id !== c.id) as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
                  </select>
                </label>
                <button class="primary" type="submit" disabled={!moveTo}>Move and remove</button>
                <button class="link" type="button" onclick={() => (removing = null)}>Cancel</button>
              </form>
            </li>
          {/if}
        {/each}
      </ul>
      <form class="row-form" onsubmit={(e) => add(e, l.kind)}>
        <input class="grow" placeholder={l.example} aria-label="New {l.title.toLowerCase().replace("ies", "y")}" bind:value={adding[l.kind]} maxlength="60" required />
        <button type="submit">Add</button>
      </form>
    </section>
  {/each}
</div>
