# 纸上算法

[books.cp4.fun](https://books.cp4.fun/) · 在同一张图上逐步看算法怎么变。

- **推演卡**：区间加法和最小值权重和、Dijkstra 最短路、子区间最小值之和（`/#minima`）。拖动区间端点，查看最小值位置和三部分贡献。卡片可以独立打开；学习无需账号或模型。
- **立体书**：保留 Dijkstra 的四张 3D 地图和路线比较。WebGL 不可用时显示平面图。原有 `/#dijkstra` 链接仍可直接打开地图。
- **生成推演卡**：给出要讲的问题，从你配置的 OpenAI-compatible 模型生成配方。由固定算法在本地计算步骤和答案，模型不会向网页写入可执行代码。

## 本地运行

需要 Node.js 22.12+。

```sh
npm ci
npm run dev
```

只看已有卡片和立体书，不需要启动 API。要管理 Provider 或生成卡片，在第二个终端启动私有服务：

```sh
export CPBOOKS_ADMIN_TOKEN="$(openssl rand -hex 24)"
export CPBOOKS_DATA_DIR="$HOME/.cpbooks"
printf '本地访问令牌：%s\n' "$CPBOOKS_ADMIN_TOKEN"
npm run api
```

网页打开「模型设置」，填访问令牌，再添加 Provider。Base URL 填 API 前缀，例如 `https://api.example.com/v1`；不要填写 `chat/completions` 地址。保存后可读取模型列表、全选或取消、单独勾选，也可以填写未列出的模型 ID。选择已启用的模型作为默认。详细设置和部署边界见 [Provider 配置](docs/providers.md)。

## 测试

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

浏览器测试使用本地模拟 Provider，不请求真实模型或消费 API 额度。`CHROMIUM_PATH` 可指定已安装的 Chromium。

## 部署

`npm run build` 生成纯静态 `dist/`，原有静态部署不变，不会自动启动或公开模型服务。需要在线生成时，另行部署 Node 服务，用 HTTPS 网关把同域 `/api/` 路由至本机服务，并只向管理者发放访问令牌。不要将模型密钥写入前端变量或发布构件。

GitHub Actions 验证 PR；`main` 推送通过后触发现有带签名的部署通知。通知被接收不等于服务器已构建成功。部署密钥仍在仓库 Actions Secret `DEPLOY_WEBHOOK_SECRET`，不提交进仓库。

## 项目结构

- `src/lessons/`：算法状态、推演配方和示例。
- `src/scene/`：Three.js 地图场景。
- `src/ui/`：Svelte 组件与 Vercel Labs UI SDK 控件。
- `server/`：私有 Provider 设置和 Vercel AI SDK 调用。
