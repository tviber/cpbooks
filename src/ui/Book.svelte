<script>
  import './home.css';
  import { icons } from './shared.js';
  import { MAP_SCENARIOS } from '../lessons/towns.js';
  import { createMapLesson, mapDisplay } from '../lessons/dijkstra.js';
  import { lastReadLesson, lessonForLocation } from '../lessons/progress.js';
  import { dijkstraView } from './dijkstra-view.js';
  import { MapSigns } from './map-signs.js';

  let { route, visible, navigation } = $props();
  let teaching = $derived(visible && route.startsWith('#dijkstra'));
  let opened = $derived(route === '#contents');
  let lesson = $state.raw(createMapLesson()), saved = $state.raw(null);
  let display = $derived(mapDisplay(lesson));
  let view = $derived(dijkstraView(lesson, display));
  let { scenario, source, comparing, index, frames, playing } = $derived(lesson);
  let { inspected, frame, routes } = $derived(display);
  let done = $derived(index === frames.length - 1);
  let container, drawer, title, contents, cover;
  let signs, scene, loading, running = false;
  let flat = $state(false), warning = $state('');

  async function setup() {
    try {
      const { BookScene } = await import('../scene/renderer.js');
      scene = new BookScene(container, action => {
        if (action.type === 'stop') inspect(action.id);
      });
    } catch { flat = true; }
    signs = new MapSigns(container);
    if (!scene) signs.useFlatMap();
    container.addEventListener('scene-error', event => warning = event.detail);
    container.addEventListener('click', event => {
      const stop = event.target.closest('[data-stop]');
      if (stop) inspect(stop.dataset.stop);
    });
  }
  $effect(() => {
    navigation;
    if (drawer.open) drawer.close();
    if (!teaching) {
      saved = lastReadLesson();
      scene?.renderer.setAnimationLoop(null);
      running = false;
      if (visible) (opened ? contents : cover).focus({preventScroll:true});
      return;
    }
    lesson = lessonForLocation();
    title.focus({preventScroll:true});
  });
  $effect(() => {
    if (!teaching) return;
    const snapshot = lesson;
    const { source,index,target,comparing,inspected,routeIndex } = snapshot;
    const dijkstra = { scenario:snapshot.scenario.id,source,index,target,comparing,inspected,routeIndex };
    try { localStorage.setItem('dijkstra.last',JSON.stringify(dijkstra)); } catch {}
    history.replaceState({...history.state,lessonHash:location.hash,dijkstra},'');
    document.title = snapshot.scenario.name + ' · Dijkstra 最短路';
    loading ??= setup();
    loading.then(() => {
      if (!teaching) {scene?.renderer.setAnimationLoop(null); return;}
      if (snapshot !== lesson) return;
      signs.update(display);
      scene?.setMap(display,signs);
      if (scene && !running) {
        scene.resize();
        scene.home();
        scene.reopen();
        scene.renderer.setAnimationLoop(scene.frame);
        running = true;
      }
    });
  });
  $effect(() => {
    if (teaching && playing) {
      const timer = setTimeout(() => step(index+1,true),3400);
      return () => clearTimeout(timer);
    }
  });
  function update(patch, sync = false) {
    lesson = {...lesson,playing:false,...patch};
    if (!sync) return;
    const {scenario,comparing} = lesson;
    const path = '#dijkstra'+(scenario.id==='everyday'&&!comparing ? '' : '/'+scenario.id+(comparing?'/compare':''));
    if (location.hash !== path) history.pushState(null,'',path);
  }
  function change(id,start) {
    const next = createMapLesson(id,start);
    if (scenario.id === id) next.target = lesson.target === next.source ? source : lesson.target;
    update({...next,comparing},true);
  }
  function step(i,play=false) {
    update({index:i,playing:play && i < frames.length-1,inspected:null,routeIndex:0,comparing:false},true);
  }
  function inspect(id) {
    update({target:id,inspected: comparing ? lesson.inspected : lesson.inspected === id ? null : id,routeIndex:0});
  }
  function resume() {
    const hash = '#dijkstra/'+saved.scenario.id+(saved.comparing ? '/compare' : '');
    history.pushState({lessonHash:hash,dijkstra:{...saved,frames:undefined,scenario:saved.scenario.id}},'',hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
</script>

<svelte:document onvisibilitychange={() => {if (document.hidden && playing) update({})}}/>
<div hidden={!visible}>
  <header class="site-header">
    <a class="brand" href="#tree">{@html icons.book}<span>纸上算法</span></a>
    <div class="header-tools">
      {#if teaching}
        <a href="#contents">选择地图</a>
        <button class="icon-button" aria-label="播放设置" onclick={() => {update({});drawer.showModal()}}>{@html icons.settings}</button>
      {:else}<a href="#shortest">返回推演卡</a>{/if}
    </div>
  </header>
  <main class="book-home" id="book-home" class:is-open={opened} hidden={teaching}>
    <div class="book-stage">
      <section class="open-spread" aria-label="第一章" inert={!opened}>
        <div class="spread-page spread-left">
          <span class="chapter-kicker">第一章</span>
          <h1>Dijkstra <br/>最短路</h1>
          <p>经过的站点越少，用时就越短吗？</p>
          {#if saved}<button class="text-button" id="resume-lesson" onclick={resume}>继续上次推演</button>{/if}
        </div>
        <div class="spread-page spread-right">
          <h2 id="contents-title" bind:this={contents} tabindex="-1">选择地图</h2>
          <nav class="chapter-scenes" aria-label="地图">
            {#each MAP_SCENARIOS as map}
              <a class="scene-link" href={'#dijkstra/'+map.id}><span><strong>{map.name}</strong><small>{map.stops[0].name} → {map.stops.at(-1).name}</small></span><span class="scene-count">{map.stops.length} 站</span>{@html icons.arrow}</a>
            {/each}
          </nav>
          <a class="close-book" href="#book">合上书本</a>
        </div>
      </section>
      <div class="book-cover" inert={opened}><div class="cover-face">
        <div class="cover-imprint" aria-hidden="true">{@html icons.book}</div>
        <h1>纸上算法</h1>
        <p class="cover-subtitle">互动立体书</p>
        <div class="cover-landscape" aria-hidden="true"></div>
        <a href="#contents" class="open-book" bind:this={cover}><small>第一章</small><span>Dijkstra 最短路 {@html icons.arrow}</span></a>
      </div></div>
    </div>
  </main>
  <main class="studio" data-mode="dijkstra" data-town={scenario.id} hidden={!teaching}>
    <section class="intro"><h1 id="lesson-title" bind:this={title} tabindex="-1">{scenario.name}的最短路</h1><p>Dijkstra · {view.subtitle}</p></section>
    <div class="map-switches">
      <label for="map-scenario">场景</label>
      <select id="map-scenario" value={scenario.id} onchange={e => change(e.currentTarget.value)}>
        {#each MAP_SCENARIOS as map}<option value={map.id}>{map.name} · {map.stops.length} 站</option>{/each}
      </select>
      <button id="map-compare" aria-pressed={comparing} onclick={() => update({comparing:!comparing,routeIndex:0},true)}>{comparing ? '返回推演' : '比较路线'}</button>
    </div>
    <div class="live-stats"><span class="map-count">
      {#if comparing}最短 <strong>{frame.distance[inspected]}</strong> 分钟
      {:else}已确定 <strong>{frame.settled.length}<small> / {scenario.stops.length}</small></strong> 站{/if}
    </span></div>
    <section class="scene-wrap" aria-label="立体地图"><div id="scene" class="scene" bind:this={container}></div></section>
    <div class="interaction-area">
      <div id="controls" class="control-dock">
        {#if comparing}
          <div class="map-step"><small>{view.names[source]} → {view.names[inspected]}</small><strong>{routes.length > 1 ? routes.length+' 条并列最短路' : '最短路线'}</strong></div>
          <div class="route-choices"><label for="map-target">终点</label>
            <select id="map-target" value={inspected} onchange={e => inspect(e.currentTarget.value)}>
              {#each scenario.stops as stop}<option value={stop.id}>{stop.name}</option>{/each}
            </select>
            {@render alternate()}
          </div>
          <div class="route-sum">{view.travelTimes.length > 1 ? view.travelTimes.join(' + ')+' = ' : ''}<b>{frame.distance[inspected]}</b> 分钟</div>
        {:else}
          <div class="map-step"><small>第 {index+1} / {frames.length} 步</small><strong>{view.step}</strong></div>
          <div class="map-transport">
            <button id="map-back" disabled={!index} onclick={() => step(index-1)}>上一步</button>
            <button id="map-play" class:primary={done} onclick={() => playing ? update({}) : step(done?0:index+1,true)}>
              <span class="play-symbol" aria-hidden="true">{playing?'Ⅱ':'▶'}</span>{playing?'暂停':done?'重新播放':'自动演示'}
            </button>
            {#if done && routes.length>1}{@render alternate()}
            {:else}<button id="map-next" class="primary" disabled={done} onclick={() => step(index+1)}>下一步</button>{/if}
          </div>
        {/if}
      </div>
      <div id="feedback" class="feedback" role="status">{warning || view.message}</div>
    </div>
    <span class="scene-hint">{flat?'平面地图 · ':''}圆牌 · 路段用时　方牌 · 总用时（分）</span>
    <div class="scene-tools">
      <button hidden={flat} class="round-button" aria-label="恢复视角" onclick={() => scene?.home()}>{@html icons.view}</button>
      <button class="round-button" aria-label="重置实验" onclick={() => step(0)}>{@html icons.reset}</button>
    </div>
  </main>
  <dialog id="study-drawer" class="study-drawer" aria-labelledby="drawer-title" bind:this={drawer}>
    <div class="drawer-heading"><h2 id="drawer-title">播放设置</h2><button class="icon-button" aria-label="关闭设置" onclick={() => drawer.close()}>{@html icons.close}</button></div>
    <div class="drawer-content">
      <div class="settings-group"><label>出发站
        <select id="map-source" value={source} onchange={e => {change(scenario.id,e.currentTarget.value);drawer.close()}}>
          {#each scenario.stops as stop}<option value={stop.id}>{stop.name}</option>{/each}
        </select>
      </label></div>
      <div class="settings-group"><label>第 {index+1} 步<input id="map-seek" type="range" min="1" max={frames.length} value={index+1} aria-label="演示步骤" onchange={e => step(+e.currentTarget.value-1)}/></label></div>
      <details><summary>{scenario.name} · 道路用时</summary>
        <ul>{#each scenario.roads as road}<li>{view.names[road.from]} ↔ {view.names[road.to]}　{road.minutes} 分钟</li>{/each}</ul>
      </details>
    </div>
  </dialog>
</div>
{#snippet alternate()}
  {#if routes.length>1}
    <button class="primary" id="map-alternate" onclick={() => update({routeIndex:(lesson.routeIndex+1)%routes.length})}>换条走法 {lesson.routeIndex+1}/{routes.length}</button>
  {/if}
{/snippet}
