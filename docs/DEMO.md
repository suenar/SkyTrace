# SkyTrace 1.0.0 static demo / 静态演示

[English README](../README.md) · [中文 README](../README.zh-CN.md)

## 直接打开

从成功的 **Verify** 工作流下载 `SkyTrace-demo` 产物并解压，或在项目中运行 `pnpm build:demo` 生成 `dist-demo/SkyTrace-demo.html`。双击 HTML 文件即可浏览，也可以只分享这一个文件，无需安装或启动服务。

文件约 48 MiB，包含离线地图（含机场点阵）、飞行统计与时间线、只读记录和双语指南。在飞行统计可切换主型号和子型号、拖动分类卡片，或点击高频航线跳到地图。航班和航司均为虚构示例，机场地理信息来自项目公开目录。选择 NASA 在线高清底图时需要联网。

完整的 `dist-demo/` 还可作为普通静态网站托管。需要发布到 GitHub Pages 时，在仓库 **Settings → Pages** 中将来源设为 **GitHub Actions**，然后手动运行 **Publish static demo** 工作流。在线首页来自 `dist-demo/index.html`，同目录的 `SkyTrace-demo.html` 可单独下载。

## Open directly

Download and unzip the `SkyTrace-demo` artifact from a successful **Verify** workflow run, or run `pnpm build:demo` to generate `dist-demo/SkyTrace-demo.html`. Double-click the HTML file to open it in your browser. Share that single file with anyone who wants to preview the app without installing it or running a server.

The file is about 48 MiB and includes offline maps with Airport dots, Statistics with a flight timeline, a read-only journal and bilingual help. In Statistics, switch between main aircraft models and recorded variants, drag the category cards, or open a popular route on the atlas. Flights and airlines are fictional. Airport geography comes from the public catalogue. The optional high-resolution NASA basemap requires an internet connection.

For web hosting, serve the full `dist-demo/` directory. For GitHub Pages, set the repository’s **Settings → Pages** source to **GitHub Actions** and manually run **Publish static demo**. The hosted entry point is `dist-demo/index.html`, and the single-file `SkyTrace-demo.html` can be downloaded from the same directory. [GitHub Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
