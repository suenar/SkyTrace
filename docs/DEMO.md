# Static demo / 静态演示

[English README](../README.md) · [中文 README](../README.zh-CN.md)

## 本地预览

```sh
pnpm build:demo
pnpm preview:demo
```

打开 http://127.0.0.1:4173。此版本只需要静态文件服务器，不启动 Express，也不读取 SQLite 或 API 配置。108 条行程、三家航空公司均为虚构示例，机场地理信息来自项目公开目录。界面支持三种地图、筛选、统计、只读记录、中英文指南与全站日夜模式；没有导入、编辑、删除、API 配置或导出入口。可选 NASA 在线底图仍会联网，默认普通底图使用本地资产。

`dist-demo/` 为完整输出，可用于支持普通静态文件的托管服务；资源使用相对路径，章节使用 hash 导航，支持仓库名子目录。不要双击 `index.html` 使用 `file://` 打开，浏览器会限制模块与数据请求。

## 上传 GitHub 后发布

1. 上传项目源代码，按项目 `.gitignore` 排除个人数据。不要上传运行数据库、私人配置、真实行程截图。
2. 在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 在 **Actions → Publish static demo → Run workflow** 手动运行。此工作流只上传 `dist-demo/`，普通 push 不会发布网站。
4. 工作流成功后，使用其 `github-pages` 环境给出的地址，在两份 README 的演示入口处添加 `[在线演示](实际网址)`。本项目尚未配置真实仓库域名，因此没有假设已上线的地址。

发布机制见 [GitHub 官方说明](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。本轮只准备文件，未推送或部署。

## Local preview

Run `pnpm build:demo`, then `pnpm preview:demo`, and open http://127.0.0.1:4173. The output uses no Express server, SQLite database or API credentials. Its 108 itineraries and three airlines are fictional; only airport geography comes from the public catalogue. It includes all map modes, filters, statistics, a read-only journal, bilingual web help and day/night themes. Optional NASA imagery makes network requests; the default plain map uses bundled assets.

Serve `dist-demo/` with any static web server. Relative assets and hash navigation support project subdirectories; opening `index.html` directly with `file://` is unsupported. The demo deliberately exposes no editing, import, export or API-configuration controls.

## Publish after uploading the repository

Choose **GitHub Actions** as the Pages source in repository settings, then manually run **Publish static demo**. Only `dist-demo/` is published; pushes do not trigger deployment. Use the successful workflow's `github-pages` URL to add a live-demo link to both READMEs. No live repository URL is assumed here. See [GitHub's workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

The build reuses `shared/analytics.ts` for exactly the same filtering and aggregation as the local app. `src/demo/api.ts` rejects unsupported or mutating requests and cannot fall through to a backend. `src/demo/airports.json` is a small public-catalogue subset; no personal export is used to create it.
