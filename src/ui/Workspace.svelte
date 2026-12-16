<script>
  import { onMount } from 'svelte';
  import { buildCard } from '../lessons/cards.js';
  import Card from './Card.svelte';
  import Providers from './Providers.svelte';

  let { page } = $props();
  let token = $state(''), password = $state(''), error = $state('');
  let data = $state(null), busy = $state(false);
  let generated = $state(null), prompt = $state('');
  let current = $derived(data?.defaultModel);
  let service = $derived(data?.providers.find(p => p.id === current?.providerId));

  async function request(path='', method='GET', body) {
    if (busy) return false;
    if (path === 'generate') generated = null;
    busy = true;
    error = '';
    try {
      const headers = {};
      if (token) headers.Authorization = 'Bearer ' + token;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch('/api/' + (path || 'providers'), {
        method, headers, body:JSON.stringify(body), cache:'no-store', redirect:'error',
        signal: AbortSignal.timeout(90000)
      });
      const result = await response.json().catch(() => null);
      if (response.status === 401) {
        error = token ? '服务口令不正确，请重新输入。' : '';
        token = '';
        data = null;
        return false;
      }
      if (!response.ok || !result) {
        error = result?.error || '无法连接到模型服务。';
        return false;
      }
      if (path === 'generate') generated = buildCard(result.card);
      else if (Array.isArray(result.providers)) data = result;
      else throw new Error();
      return true;
    } catch (e) {
      error = e.name === 'TimeoutError' ? '请求超时，请重试。' : '模型服务不可用或响应格式有误。';
      return false;
    } finally { busy = false; }
  }
  onMount(() => { request(); });
  function connect(event) {
    event.preventDefault();
    token = password.trim();
    password = '';
    request();
  }
</script>

{#if page === 'providers' || page === 'generate'}
  <section aria-busy={busy}>
    <h1 tabindex="-1">{page === 'providers' ? '模型设置' : '生成卡片'}</h1>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if !data}
      <form class="sheet row" onsubmit={connect}>
        <label>服务口令<input type="password" autocomplete="off" bind:value={password} /></label>
        <button class="primary" disabled={busy}>连接</button>
      </form>
    {:else if page === 'providers'}
      <Providers {data} {busy} {request}/>
    {:else}
      <form class="sheet" onsubmit={e => {e.preventDefault();request('generate','POST',{prompt:prompt.trim()})}}>
        <label>知识点或问题
          <textarea rows="3" maxlength="1500" bind:value={prompt} placeholder="例：在线段树中，给前 3 个数各加 1，最小值的权重和会怎样变化？"></textarea>
        </label>
        <div class="between">
          <a href="#providers">{service ? service.name+' / '+current.model : '设置默认模型'}</a>
          <button disabled={!service || busy || !prompt.trim()} class="primary">{busy ? '生成中…' : '生成'}</button>
        </div>
      </form>
      {#if generated}{#key generated}<Card card={generated}/>{/key}{/if}
    {/if}
  </section>
{/if}
