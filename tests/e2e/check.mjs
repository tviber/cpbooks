import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { createApi } from '../../server/index.js';
import { fixture, key, listen, replies, token, tree } from './fixture.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cpbooks-e2e-'));
const screenshots = process.env.CPBOOKS_SCREENSHOTS;
const mock = fixture();
let api, web, browser;
try {
  const origin = await listen(mock.server);
  api = createApi({token, dir, origins: new Set([origin])});
  process.env.CPBOOKS_API_PORT = new URL(await listen(api)).port;
  web = await preview({preview: {host: '127.0.0.1', port: 0}});
  const url = 'http://127.0.0.1:' + web.httpServer.address().port;
  const executablePath = process.env.CHROMIUM_PATH;
  browser = await chromium.launch({executablePath});
  const page = await browser.newPage({viewport: {width: 1240, height: 880}});
  page.setDefaultTimeout(10000);
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  page.on('request', request => {
    if (request.url().startsWith(origin + '/')) problems.push('Browser contacted provider directly');
  });

  const button = name => page.getByRole('button', {name, exact: true});
  const link = name => page.getByRole('link', {name, exact: true});
  const field = name => page.getByLabel(name, {exact: true});
  const next = button('下一步');
  const panel = page.getByRole('tabpanel');
  async function shot(name) {
    if (!screenshots) return;
    await mkdir(screenshots, {recursive: true});
    await page.screenshot({path: join(screenshots, name + '.png'), fullPage: true});
  }
  async function result(expected) {
    await panel.locator('.result').getByText(expected, {exact:true}).waitFor();
    await panel.locator('svg').first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page overflow');
  }
  async function sequence(name) {
    for (const [i,value] of ['(1, 6)', '(2, 21)', '(2, 15)'].entries()) {
      if (i) await next.click();
      await result(value);
      if (name) await shot(name + '-' + i);
    }
    assert.ok(await next.isDisabled());
  }
  async function finishGraph(distance) {
    await panel.locator(".result").getByText("∞", {exact:true}).waitFor();
    for (let i = 0; i < 20 && await next.isEnabled(); i++) await next.click();
    assert.ok(await next.isDisabled());
    await result(distance);
  }
  async function minima(l, r, pivot, total) {
    assert.equal(await field('左端点 l').inputValue(), String(l));
    assert.equal(await field('右端点 r').inputValue(), String(r));
    assert.equal((await page.getByTestId('minima-pivot').innerText()).trim(), String(pivot));
    assert.equal((await page.getByTestId('minima-total').innerText()).trim(), String(total));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'minima page overflow');
  }
  async function action(method, path, run, status = 200) {
    const pending = page.waitForResponse(r => r.request().method() === method && r.url().endsWith(path));
    const [response] = await Promise.all([pending, run()]);
    const raw = await response.text();
    assert.ok(!raw.includes(key), 'API returned provider secret');
    assert.equal(response.status(), status, raw);
    return JSON.parse(raw);
  }

  await page.goto(url);
  await sequence('tree');
  await button('上一步').click();
  await result('(2, 21)');
  await field('查看实际存储值').check();
  await result('(2, 21)');
  await link('最短路').click();
  await finishGraph('4');
  await shot('shortest');
  console.log('OK: built-in lessons');

  await link('模型设置').click();
  await field('服务口令').fill(token);
  await action('GET', '/api/providers', () => button('连接').click());
  await button('添加服务商').click();
  await field('服务商名称').fill('初始');
  await field('Base URL').fill(origin + '/v1/');
  await field('API Key').fill(key);
  const initial = await action('POST', '/api/providers', () => button('保存').click());
  const id = initial.providers[0].id;
  const path = '/api/providers/' + id;
  await button('编辑').click();
  await field('服务商名称').fill('本地');
  assert.equal(await field('API Key').inputValue(), '');
  await action('PATCH', path, () => button('保存').click());
  const refresh = () => action('POST', path + '/models', () => button('获取模型').click());
  await refresh();
  await button('全不选').click();
  assert.equal(await page.getByRole('checkbox', {checked: true}).count(), 0);
  await button('全选').click();
  assert.equal(await page.getByRole('checkbox', {checked: true}).count(), 3);
  await field('mini').uncheck();
  await field('自定义模型').fill('custom/math');
  await button('添加模型名').click();
  const saved = await action('PATCH', path, () => button('保存选择').click());
  assert.deepEqual(saved.providers[0].enabledModels.sort(), ['custom/math', 'math', 'pro']);
  mock.models = ['math', 'new'];
  const updated = await refresh();
  assert.deepEqual(updated.providers[0].enabledModels.sort(), ['custom/math', 'math']);
  const selected = await action('PUT', '/api/default-model',
    () => page.getByRole('combobox', {name:'默认模型'}).selectOption({label:'本地 / custom/math'}));
  assert.deepEqual(selected.defaultModel, {providerId:id, model:'custom/math'});
  await shot('providers');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile-providers');
  console.log('OK: model refresh, subset, custom, default');

  await link('生成卡片').click();
  for (const prompt of Object.keys(replies)) {
    await field('知识点或问题').fill(prompt);
    const bad = ['未知模板', '残缺回复', '网络流'].includes(prompt);
    const before = mock.calls.length;
    const data = await action('POST', '/api/generate', () => button('生成').click(), bad ? 422 : 200);
    const calls = mock.calls.slice(before);
    assert.equal(calls.length, prompt === '兼容模式' ? 2 : 1);
    assert.deepEqual(calls[0].response_format, {type:'json_object'});
    assert.ok(calls[0].messages.some(m => m.role === 'system' && m.content.includes(tree.engine)));
    if (calls.length > 1) assert.equal(calls[1].response_format, undefined);
    for (const call of calls) assert.equal(call.model, 'custom/math');
    if (bad) {
      assert.equal(data.code, prompt === '网络流' ? 'unsupported_topic' : 'invalid_card');
      assert.equal(await page.getByTestId('minima-total').count(), 0);
      await page.getByText(data.error, {exact:true}).waitFor();
    } else {
      await page.getByRole('heading', {name:data.card.title}).waitFor();
      if (prompt === '子数组最小值之和') {
        assert.ok(calls[0].messages.some(m => m.role === 'system' && m.content.includes('subarray-min-sum')));
        await minima(2, 7, 4, 64);
        await field('左端点 l').press('ArrowLeft');
        await minima(1, 7, 4, 86);
        await field('左端点 l').press('ArrowRight');
        await minima(2, 7, 4, 64);
        await field('右端点 r').press('ArrowLeft');
        await minima(2, 6, 4, 44);
        await shot('mobile-generated-minima');
      } else if (prompt === '最短路') await finishGraph('3');
      else await sequence(prompt === '区间加法' ? 'generated' : undefined);
    }
    console.log('OK:', prompt);
  }
  assert.ok(!await page.evaluate(k => JSON.stringify([localStorage, sessionStorage, document.body.innerText]).includes(k), key));

  await link('模型设置').click();
  await button('删除').click();
  const deleted = await action('DELETE', path, () => button('确认删除').click());
  assert.deepEqual(deleted, {providers:[], defaultModel:null});

  await page.setViewportSize({width:390,height:844});
  await link('线段树').click();
  await sequence('mobile');
  await link('最短路').click();
  await finishGraph('4');
  await shot('mobile-shortest');
  // Static hosting: /api is unavailable. Bookmarks and built-in lessons must still work.
  await page.route('**/api/**', route => route.fulfill({status:404,body:'Not found'}));
  await page.reload();
  await link('生成卡片').click();
  await page.getByRole('alert').waitFor();
  await link('区间最小值和').click();
  await minima(1, 8, 2, 72);
  await shot('mobile-minima');
  await page.getByText('Lᵢ 和 Rᵢ 怎么算？', { exact:true }).click();
  await page.getByText('L[3] = 1 + 1 + 4 = 6', { exact:true }).waitFor();
  await field('固定位置 i').selectOption('2');
  await page.getByText('L[2] = 1 + 1 = 2', { exact:true }).waitFor();
  await page.getByText('R[2] = 1 + 1 + 1 + 1 + 1 + 1 + 1 = 7', { exact:true }).waitFor();
  await minima(1, 8, 2, 72);
  for (let i = 0; i < 3; i++) await field('左端点 l').press('ArrowRight');
  await minima(4, 8, 4, 41);
  for (let i = 0; i < 4; i++) await field('右端点 r').press('ArrowLeft');
  await minima(4, 4, 4, 2);
  await link('线段树').click();
  await result('(1, 6)');
  const first = page.getByRole('tab').first();
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await result('(2, 21)');
  await page.setViewportSize({width:1240,height:880});
  await page.goto(url + '/#dijkstra/tie/compare');
  await button('换条走法 1/2').click();
  await button('换条走法 2/2').waitFor();
  assert.equal(await page.locator('.route-sum b').innerText(), '8');
  await button('返回推演').click();
  await page.locator('#map-next').click();
  await link('选择地图').click();
  await link('返回推演卡').click();
  await result('∞');
  assert.deepEqual(problems, []);
  console.log('OK: deletion, mobile layout, no browser errors');
} finally {
  await browser?.close();
  await web?.close();
  api?.close();
  mock.server.close();
  await rm(dir, {recursive:true, force:true});
}
