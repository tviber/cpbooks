<script>
  import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/svelte/tabs';
  import Diagram from './Diagram.svelte';
  import Minima from './Minima.svelte';

  let { card } = $props();
  let tree = $derived(card.spec.engine === 'range-add/min-weight-sum');
  let step = $state('0');
  let stored = $state(false);
  let guess = $state('');
  let selected = $derived(Number(step));
  let list = $state();
  $effect(() => {
    list?.querySelectorAll('[role=tab]')[selected]?.scrollIntoView({block:'nearest',inline:'nearest'});
  });
</script>

<section class="lesson">
  <div class="between">
    <h1 tabindex="-1">{card.title}</h1>
    {#if tree}
      <label class="check"><input type="checkbox" bind:checked={stored}/> 查看实际存储值</label>
    {:else if card.spec.engine === 'dijkstra'}
      <a href="#contents">打开立体书 →</a>
    {/if}
  </div>
  {#if card.minima}
    <Minima {card}/>
  {:else}
    <div class="sheet">
      <Tabs bind:value={step}>
        <div class="steps" bind:this={list}>
          <TabsList aria-label="推演步骤">
            {#each card.frames as frame,i}
              <TabsTab value={String(i)}>{frame.label}</TabsTab>
            {/each}
          </TabsList>
        </div>
        {#each card.frames as frame,i}
          <TabsPanel value={String(i)}>
            <Diagram frames={card.frames} {frame} {tree} {stored}/>
            <div class="legend">
              <span>{tree ? '含最小值' : '已确定最短路'}</span>
              <span>{tree ? '本步写入' : '本步更新'}</span>
              {#if tree}<small>{stored ? 'Δ 表示尚未下传的增量' : '（最小值，对应权重和）'}</small>{/if}
            </div>
            <div class="result between"><span>{tree ? '全局最小值与权重和' : card.spec.nodes[card.spec.source-1]+" → "+card.spec.nodes[card.spec.target-1]+" 暂记距离"}</span><strong>{frame.result}</strong></div>
            <p aria-live="polite">{frame.description}</p>
          </TabsPanel>
        {/each}
      </Tabs>
      <div class="between">
        <button disabled={!selected} onclick={() => step = String(selected-1)}>上一步</button>
        <small>{selected+1} / {card.frames.length}</small>
        <button class="primary" disabled={selected === card.frames.length-1} onclick={() => step = String(selected+1)}>下一步</button>
      </div>
    </div>
    {#if card.quiz && selected+1 === card.quiz.beforeFrame}
      <aside class="sheet">
        <h2>{card.quiz.ask}</h2>
        <div class="row">
          {#each card.quiz.choices as choice}
            <button aria-pressed={guess === choice} onclick={() => guess = choice}>{choice}</button>
          {/each}
          <span role="status">{guess ? (guess === card.quiz.answer ? '正确' : '再试一次') : ''}</span>
        </div>
      </aside>
    {/if}
  {/if}
</section>
