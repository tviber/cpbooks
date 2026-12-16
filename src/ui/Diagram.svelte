<script>
  let { frame, frames, tree, stored } = $props();
  let available = $state(0);
  const widthOf = n => Math.max(n.value.length,n.stored.length)*9+20;
  let leaves = $derived(frames.flatMap(f => f.nodes.filter(n => n.l === n.r)));
  let pitch = $derived(Math.max(76,...leaves.map(widthOf)));
  let width = $derived(tree ? Math.max(325, pitch * frame.nodes[0].r) : frame.nodes.length > 5 ? 660 : 455);
  let height = $derived(tree ? 88 + Math.max(...frame.nodes.map(n => n.depth))*93 : 372);
  let points = $derived(new Map(frame.nodes.map(n => [n.id,{
    x: tree ? n.x*width : 30 + n.x*(width-60), y: 41 + n.y*(height-82)
  }])));
</script>
<div class="diagram" bind:clientWidth={available}>
  <svg viewBox={'0 0 '+width+' '+height} role="img" aria-label={frame.label + '：' + frame.description} style:min-width={Math.round(width*.68)+'px'} style:max-width={width*1.38+'px'}>
    {#each frame.edges as edge}
      {@const a = points.get(edge.from)}
      {@const b = points.get(edge.to)}
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class:active={edge.active}/>
    {/each}
    {#each frame.edges as edge}
      {#if edge.label}
        {@const a = points.get(edge.from)}
        {@const b = points.get(edge.to)}
        <g transform={'translate('+(a.x*.62+b.x*.38)+','+(a.y*.62+b.y*.38)+')'}>
          <rect x="-18" y="-12" width="36" height="24" rx="12" fill="white"/>
          <text y="5">{edge.label}</text>
        </g>
      {/if}
    {/each}
    {#each frame.nodes as n}
      {@const p = points.get(n.id)}
      {@const w = tree ? (n.l === n.r ? pitch-6 : Math.max(pitch+10,widthOf(n))) : 88}
      <g transform={'translate('+p.x+','+p.y+')'} class:active={n.active}>
        <rect class="node" x={-w/2} y="-29" width={w} height="58" rx="10"/>
        <text y="-7">{n.label}</text>
        <text y="16" class="value">{stored ? n.stored : n.value}</text>
        {#if stored && n.lazy}
          <rect x={w/2-55} y="-39" width="59" height="18" rx="6" fill="#254d81"/>
          <text x={w/2-25} y="-25" class="lazy">Δ{n.lazy}</text>
        {/if}
        {#if n.written}<circle cx={-w/2+5} cy="-23" r="5" fill="#dc8212"/>{/if}
      </g>
    {/each}
  </svg>
</div>
{#if available && available < width*.68}<small>左右滑动查看完整图示</small>{/if}
<style>
  .diagram {overflow:auto; margin:14px 0}
  svg {display:block; width:100%; margin:auto; font: 15px var(--sans); text-anchor:middle; fill:#34423a; font-variant-numeric:tabular-nums}
  line,.node {stroke:#c2cec9;stroke-width:1.7}
  .node {fill:#f9faf9}
  .active .node {fill:#edfaf0;stroke:#239552;stroke-width:2}
  line.active {stroke:#65b58a;stroke-width:2.2}
  .value {font-size:18px;font-weight:650;fill:#16251e}
  .lazy {fill:white;font-size:13px}
</style>
