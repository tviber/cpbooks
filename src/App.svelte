<script>
  import { tick } from 'svelte';
  import { cardExamples, buildCard } from './lessons/cards.js';
  import Card from './ui/Card.svelte';
  import Workspace from './ui/Workspace.svelte';
  import { icons } from './ui/shared.js';

  const links = [['', '线段树'], ['shortest','最短路'], ['minima','区间最小值和'], ['contents','立体书'], ['generate','生成卡片'], ['providers','模型设置']];
  const [tree, shortest, minima] = cardExamples.map(buildCard);
  function readRoute() {
    if (/^#(vector|binary)(?:\/|$)/.test(location.hash)) history.replaceState(null,'','#dijkstra');
    return location.hash;
  }
  let route = $state(readRoute());
  let navigation = $state(0);
  let page = $derived(route.slice(1).split('/')[0]);
  let book = $derived(['contents','book','dijkstra'].includes(page));
  let active = $derived(book ? 'contents' : page === 'tree' ? '' : page);
  let Book = $state();
  let loadError = $state(false);
  let studio = $state(false);
  $effect(() => {
    if (book && !Book) import('./ui/Book.svelte').then(module => Book = module.default).catch(() => loadError = true);
    if (['providers','generate'].includes(page)) studio = true;
    document.title = (links.find(([id]) => id === active)?.[1] || '算法推演') + ' · 纸上算法';
  });
  async function navigate() {
    route = readRoute();
    navigation++;
    await tick();
    if (!book) document.querySelector('.lab h1')?.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
</script>

<svelte:window onhashchange={navigate} />
{#if !book}
  <header class="lab-head">
    <a class="brand" href="#tree">{@html icons.book}<span>纸上算法</span></a>
    <nav aria-label="导航">
      {#each links as [id,label]}
        <a href={'#'+id} aria-current={active === id ? 'page' : undefined}>{label}</a>
      {/each}
    </nav>
  </header>
  <main class="lab">
    {#if page !== 'generate' && page !== 'providers'}
      {#key page}<Card card={page === 'shortest' ? shortest : page === 'minima' ? minima : tree}/>{/key}
    {/if}
    {#if studio}<Workspace {page} />{/if}
  </main>
{:else if !Book}
  <p role="status">{loadError ? '立体书加载失败，请刷新页面。' : '正在打开立体书…'}</p>
{/if}
{#if Book}<Book {route} {navigation} visible={book}/>{/if}
