<script>
  let { card } = $props();
  const { values, range } = $derived(card.spec);
  const { L, R, SL, SR } = $derived(card.minima);
  let l = $state(1), r = $state(1);
  $effect.pre(() => { [l, r] = range; });
  const { m, left, cross, right, total } = $derived(card.minima.query(l, r));

  const floor = $derived(Math.min(0, ...values));
  const span = $derived(Math.max(0, ...values) - floor || 1);
  let endpoint = $state(1);
  $effect.pre(() => { endpoint = Math.min(3, values.length); });
  const endings = $derived(values.slice(0, endpoint).map((_, start) =>
    Math.min(...values.slice(start, endpoint))));
  const starts = $derived(values.slice(endpoint - 1).map((_, offset) =>
    Math.min(...values.slice(endpoint - 1, endpoint + offset))));
  const factor = x => x < 0 ? '(' + x + ')' : x;

  function moveLeft(event) {
    l = event.currentTarget.valueAsNumber;
    r = Math.max(l, r);
  }
  function moveRight(event) {
    r = event.currentTarget.valueAsNumber;
    l = Math.min(l, r);
  }
</script>

<div class="sheet minima">
  <div class="between">
    <p>在 [{l}, {r}] 内，把每个非空连续子区间的最小值相加。</p>
    <strong>F({l}, {r}) = <span data-testid="minima-total">{total}</span></strong>
  </div>

  <div class="plot" aria-hidden="true" style:--zero={-floor / span * 100 + '%'}>
    {#each values as v, j}
      {@const i = j + 1}
      <div class:outside={i < l || i > r} class:pivot={i === m} class:after={i > m}>
        <b>{v}</b>
        <div class="bar">
          <i style:bottom={(Math.min(v, 0) - floor) / span * 100 + '%'} style:height={Math.abs(v) / span * 100 + '%'}></i>
        </div>
        <small>{i === m ? 'm' : i}</small>
      </div>
    {/each}
  </div>

  <div class="controls">
    <label>左端点 l = {l}
      <input type="range" aria-label="左端点 l" min="1" max={values.length} value={l} oninput={moveLeft}/>
    </label>
    <label>右端点 r = {r}
      <input type="range" aria-label="右端点 r" min="1" max={values.length} value={r} oninput={moveRight}/>
    </label>
  </div>

  <div class="result" aria-live="polite">
    最小值 <b>{values[m - 1]}</b> 最早出现在 m = <b data-testid="minima-pivot">{m}</b>
    <span class="sr-only">，区间答案为 {total}</span>
  </div>
  <div class="parts">
    <div>
      <span>在 m 左侧</span><b>{left}</b>
      <small>{factor(SR[m-1] - SR[l-1])} − {m-l} × {factor(R[m])}</small>
    </div>
    <div class="pivot">
      <span>包含 m</span><b>{cross}</b>
      <small>{factor(values[m-1])} × {m-l+1} × {r-m+1}</small>
    </div>
    <div class="after">
      <span>在 m 右侧</span><b>{right}</b>
      <small>{factor(SL[r] - SL[m])} − {r-m} × {factor(L[m])}</small>
    </div>
  </div>

  <div class="scroll">
    <table aria-label="全数组的端点贡献">
      <thead>
        <tr><th scope="col">位置 i</th>
          {#each values as _, j}<th scope="col" class:pivot={j + 1 === m}>{j+1}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each [['A', values], ['L', L.slice(1)], ['R', R.slice(1)]] as [label, row]}
          <tr>
            <th scope="row">{label}ᵢ</th>
            {#each row as v, j}
              <td class:pivot={j + 1 === m} class:outside={j + 1 < l || j + 1 > r}>{v}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <small>在整个数组中，Lᵢ 把以 i 结尾的子区间最小值相加，Rᵢ 则统计以 i 开头的子区间。</small>

  <details>
    <summary>Lᵢ 和 Rᵢ 怎么算？</summary>
    <label class="endpoint">固定位置 i
      <select aria-label="固定位置 i" bind:value={endpoint}>
        {#each values as _, j}<option value={j+1}>{j+1}</option>{/each}
      </select>
    </label>
    <p>以 {endpoint} 结尾，起点从 1 到 {endpoint}：</p>
    <b>L[{endpoint}] = {endings.map(factor).join(' + ')} = {L[endpoint]}</b>
    <p>以 {endpoint} 开头，终点从 {endpoint} 到 {values.length}：</p>
    <b>R[{endpoint}] = {starts.map(factor).join(' + ')} = {R[endpoint]}</b>
  </details>
  <details>
    <summary>为什么要减去重复的贡献？</summary>
    <p>左侧有 {m-l} 个起点。把它们的 Rᵢ 相加，得到 {SR[m-1] - SR[l-1]}，但每个起点都多算了终点在 m 或更远的部分。</p>
    <p>从任意这样的起点走到 m，最小值都是 {values[m-1]}。再往右延伸，就和直接从 m 出发一样。所以每个起点都要扣掉 Rₘ = {R[m]}。</p>
    <p>右侧同理，{r-m} 个终点各扣掉 Lₘ = {L[m]}。包含 m 的区间有 {m-l+1} 种起点、{r-m+1} 种终点，每个区间都贡献 {values[m-1]}。</p>
  </details>
</div>

<style>
  .minima {--tone:#2465a4;--tint:#edf5ff;font-variant-numeric:tabular-nums}
  .pivot {--tone:#136c50;--tint:#e1f4eb}
  .after {--tone:#7152a6;--tint:#f4effc}
  .outside {--tone:#7a8780;color:#738078}
  .between strong {font-size:22px;color:var(--accent)}
  .plot,.controls {display:flex;gap:clamp(3px,1vw,13px)}
  .plot>div {flex:1;min-width:0;text-align:center;color:var(--tone)}
  .plot b {display:block;font-size:clamp(12px,2vw,17px);white-space:nowrap}
  .bar {margin:5px auto;height:clamp(72px,13vw,118px);max-width:62px;position:relative}
  .bar:before,.bar i {position:absolute;inset-inline:0}
  .bar:before {content:'';bottom:var(--zero);border-top:1px solid var(--line)}
  .bar i {background:var(--tone);border-radius:4px;opacity:.76;min-height:1px}
  .pivot i {opacity:1}
  .outside i {opacity:.23}
  .plot .pivot small {font-weight:700;color:var(--accent)}
  .controls {gap:24px}
  input[type=range] {accent-color:var(--accent);cursor:pointer;width:100%;padding:0;min-width:0;margin:0;border:none}
  .parts {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
  .parts>div {background:var(--tint);padding:12px;border-radius:12px;color:var(--tone)}
  .parts b {display:block;font-size:24px}
  .parts small {display:block}
  .scroll {overflow:auto}
  table {width:100%;border-collapse:collapse;font-size:15px;text-align:center;white-space:nowrap}
  th,td {padding:4px 6px;border-bottom:1px solid var(--line)}
  th:first-child {text-align:left}
  table .pivot {background:var(--tint);color:var(--tone);font-weight:bold}
  .minima>small {display:block}
  summary {cursor:pointer;color:var(--accent);font-weight:600}
  details p {padding-top:8px}
  .minima .endpoint {grid-template-columns:auto 6em;justify-content:start;align-items:center;gap:10px;margin-top:10px}
  @media(max-width:600px) {
    .parts {grid-template-columns:1fr;gap:5px}
    .parts>div {display:grid;grid-template-columns:5.5em 1fr auto;align-items:center;padding:6px 9px;gap:4px;font-size:14px}
    .parts b {grid-column:3;grid-row:1;font-size:18px}
    .parts small {font-size:13px}
    th,td {padding:4px;font-size:13px}
    .plot:has(>div:nth-child(9)) b {writing-mode:vertical-rl;transform:rotate(180deg);height:35px;margin:auto;text-align:left}
  }
</style>
