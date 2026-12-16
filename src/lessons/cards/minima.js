// One-based positions throughout; column zero is the empty prefix.
export function prepareMinima(values) {
  const a = [0, ...values];
  const n = values.length;

  function endpointSums(step) {
    const start = step === 1 ? 1 : n;
    const stack = [], sums = Array(n + 1).fill(0);
    for (let i = start; i >= 1 && i <= n; i += step) {
      while (stack.length && a[stack.at(-1)] >= a[i]) stack.pop();
      const p = stack.at(-1) ?? start - step;
      sums[i] = (sums[p] ?? 0) + (i - p) * step * a[i];
      stack.push(i);
    }
    return sums;
  }

  const L = endpointSums(1), R = endpointSums(-1);
  const SL = [0], SR = [0];
  for (let i = 1; i <= n; i++) {
    SL.push(SL[i - 1] + L[i]);
    SR.push(SR[i - 1] + R[i]);
  }

  // Sparse table of argmins. Compare the left block first for a stable tie.
  const earlierMin = (i, j) => a[i] <= a[j] ? i : j;
  const table = [a.map((_, i) => i)];
  for (let width = 2; width <= n; width *= 2) {
    const prev = table.at(-1);
    const row = [0];
    for (let i = 1; i + width - 1 <= n; i++) row.push(earlierMin(prev[i], prev[i + width / 2]));
    table.push(row);
  }

  function query(l, r) {
    if (!Number.isInteger(l) || !Number.isInteger(r) || l < 1 || l > r || r > n) {
      throw new RangeError('请选择数组内的非空闭区间。');
    }
    const k = Math.floor(Math.log2(r - l + 1));
    const m = earlierMin(table[k][l], table[k][r - 2 ** k + 1]);
    const left = SR[m - 1] - SR[l - 1] - (m - l) * R[m];
    const right = SL[r] - SL[m] - (r - m) * L[m];
    const cross = a[m] * (m - l + 1) * (r - m + 1);
    return { l, r, m, left, cross, right, total: left + cross + right };
  }
  return { L, R, SL, SR, query };
}
