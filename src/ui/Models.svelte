<script>
  import { untrack } from 'svelte';
  let { provider, busy, request } = $props();
  let custom = $state(untrack(() => [...provider.customModels]));
  let selected = $state(untrack(() => [...provider.enabledModels]));
  let name = $state('');
  let models = $derived([...new Set([...provider.models,...custom])]);
  let dirty = $derived(JSON.stringify([custom,selected]) !== JSON.stringify([provider.customModels,provider.enabledModels]));
  function add(event) {
    event.preventDefault();
    const id = name.trim();
    if (!id) return;
    if (!models.includes(id)) custom.push(id);
    if (!selected.includes(id)) selected.push(id);
    name = '';
  }
</script>

<div class="row">
  <button disabled={busy || dirty} onclick={() => request('providers/'+provider.id+'/models','POST')}>获取模型</button>
  <button disabled={busy || !models.length} onclick={() => selected=[...models]}>全选</button>
  <button disabled={busy || !models.length} onclick={() => selected=[]}>全不选</button>
  <small>已选 {selected.length} / {models.length}</small>
</div>
<div class="models">
  {#each models as model (model)}
    <div>
      <label class="check"><input type="checkbox" value={model} disabled={busy} bind:group={selected}/>{model}</label>
      {#if custom.includes(model)}
        <button disabled={busy} aria-label={'移除 '+model} onclick={() => {
          custom=custom.filter(m=>m!==model);
          if (!provider.models.includes(model)) selected=selected.filter(m=>m!==model);
        }}>×</button>
      {/if}
    </div>
  {/each}
</div>
<form class="row" onsubmit={add}>
  <input aria-label="自定义模型" placeholder="自定义模型" bind:value={name}/>
  <button disabled={busy || !name.trim()}>添加模型名</button>
  <button type="button" class="primary" disabled={busy || !dirty} onclick={() => request('providers/'+provider.id,'PATCH',{customModels:custom,enabledModels:selected})}>保存选择</button>
</form>
