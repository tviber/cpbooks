<script>
  import Models from './Models.svelte';
  let { data, busy, request } = $props();
  let edit = $state(null), remove = $state(null);
  let key = $state(''), clear = $state(false);
  let current = $derived(data.defaultModel);
  const pair = (providerId,model) => JSON.stringify([providerId,model]);
  function displayName(provider) {
    const namesakes = data.providers.filter(p => p.name === provider.name);
    if (namesakes.length === 1) return provider.name;
    const peers = namesakes.filter(p => p.baseURL === provider.baseURL);
    const suffix = peers.length > 1 ? ' #' + (peers.findIndex(p => p.id === provider.id)+1) : '';
    return provider.name + ' (' + provider.baseURL + ')' + suffix;
  }
  function start(provider) {
    edit = {id:provider?.id, name:provider?.name || '', baseURL:provider?.baseURL || '', hasApiKey:provider?.hasApiKey};
    key = '';
    clear = false;
  }
  async function save(event) {
    event.preventDefault();
    const {id,name,baseURL} = edit;
    const body = {name:name.trim(),baseURL:baseURL.trim()};
    if (clear || key.trim()) body.apiKey = clear ? '' : key.trim();
    if (await request(id ? 'providers/'+id : 'providers',id ? 'PATCH':'POST',body)) {
      edit = null;
      key = '';
    }
  }
  async function choose(event) {
    const value = event.currentTarget.value;
    const [providerId,model] = value ? JSON.parse(value) : [];
    event.currentTarget.value = current ? pair(current.providerId,current.model) : '';
    await request('default-model','PUT',value ? {providerId,model} : null);
  }
</script>

<div class="between sheet">
  <label>默认模型
    <select disabled={busy} value={current ? pair(current.providerId,current.model) : ''} onchange={choose}>
      <option value="">未设置</option>
      {#each data.providers as p}
        {#each p.enabledModels as model}
          <option value={pair(p.id,model)}>{displayName(p)} / {model}</option>
        {/each}
      {/each}
    </select>
  </label>
  <button class="primary" disabled={busy || !!edit} onclick={() => start()}>添加服务商</button>
</div>
{#if edit}
  <form class="sheet" onsubmit={save}>
    <h2>{edit.id ? '编辑服务商' : '添加服务商'}</h2>
    <label>服务商名称<input required bind:value={edit.name}/></label>
    <label>Base URL<input type="url" required placeholder="https://api.openai.com/v1" bind:value={edit.baseURL}/></label>
    <label>API Key<input type="password" autocomplete="off" disabled={clear} bind:value={key} placeholder={edit.hasApiKey ? '留空保留原密钥，更换地址需重新输入' : '可选'} /></label>
    {#if edit.hasApiKey}<label class="check"><input type="checkbox" bind:checked={clear}/>清除密钥</label>{/if}
    <div class="row">
      <button class="primary" disabled={busy}>保存</button>
      <button type="button" disabled={busy} onclick={() => {edit=null;key=''}}>取消</button>
    </div>
  </form>
{/if}
{#each data.providers as p (p.id)}
  <section class="sheet">
    <div class="between">
      <h2>{displayName(p)}</h2>
      <div class="row">
        <button disabled={busy || !!edit} onclick={() => start(p)}>编辑</button>
        <button disabled={busy} onclick={() => remove = p.id}>删除</button>
      </div>
    </div>
    <p>{p.baseURL} · {p.hasApiKey ? '已设置密钥' : '无密钥'}</p>
    {#if remove === p.id}
      <div class="row">
        <span>删除 {p.name} 及其模型？</span>
        <button disabled={busy} onclick={async () => {if(await request('providers/'+p.id,'DELETE') && edit?.id === p.id) {edit=null;key=''}}}>确认删除</button>
        <button onclick={() => remove=null}>取消</button>
      </div>
    {/if}
    {#key JSON.stringify(p)}
      <Models provider={p} {busy} {request}/>
    {/key}
  </section>
{/each}
