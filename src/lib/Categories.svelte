<script>
  import { api, errText } from "../api.js";

  let { view, onChange, onError } = $props();

  const blank = () => ({ id: "", name: "", kind: "expense" });
  let form = $state(blank());

  let used = $derived.by(() => {
    const n = {};
    for (const t of view.data.transactions) if (t.category_id) n[t.category_id] = (n[t.category_id] ?? 0) + 1;
    return n;
  });

  async function submit(e) {
    e.preventDefault();
    try {
      onChange(await api.upsertCategory({ ...form }));
      form = blank();
    } catch (err) {
      onError(errText(err));
    }
  }

  async function remove(c) {
    try {
      onChange(await api.deleteCategory(c.id));
    } catch (err) {
      onError(errText(err));
    }
  }
</script>

<section>
  <form class="row-form" onsubmit={submit}>
    <input placeholder="Category name" bind:value={form.name} required maxlength="60" />
    <select bind:value={form.kind}>
      <option value="expense">expense</option>
      <option value="income">income</option>
    </select>
    <button class="primary" type="submit">{form.id ? "Update" : "Add category"}</button>
    {#if form.id}<button type="button" onclick={() => (form = blank())}>Cancel</button>{/if}
  </form>

  <table>
    <thead><tr><th>Name</th><th>Type</th><th class="num">Transactions</th><th></th></tr></thead>
    <tbody>
      {#each view.data.categories.toSorted((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)) as c (c.id)}
        <tr>
          <td>{c.name}</td>
          <td>{c.kind}</td>
          <td class="num">{used[c.id] ?? 0}</td>
          <td class="row-actions">
            <button class="link" onclick={() => (form = { ...c })}>Edit</button>
            <button class="link danger" onclick={() => remove(c)} title="Its transactions become uncategorised">Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>
