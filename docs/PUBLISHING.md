# GitHub publication / GitHub 发布

## 中文

首次发布使用本地 `github-public` 分支，推送到 GitHub 的 `main`。此分支从独立根提交开始，作者使用 `SkyTrace contributors <noreply@example.com>` 通用身份。本地 `main` 保留原开发历史，不随以下命令上传；不要用 `--all` 或 `--mirror` 推送，也不要将旧历史合并到公开分支。

公开内容限于源码、文档、具有来源声明的公开地理数据及虚构示例。数据库、个人导出、API 配置、凭据、截图及本地审查报告不在发布分支中。`.gitignore` 不能保护已被跟踪的文件，每次更新仍需检查暂存差异和提交作者信息。

在项目目录中依次执行；如果任何一步失败，先解决该步骤再继续：

```sh
git switch github-public
gh auth login --hostname github.com --web --scopes workflow
gh repo create SkyTrace --public --confirm
git -c push.followTags=false push -u origin github-public:main
```

登录时按提示选择 Git 的认证方式。`workflow` 权限用于上传仓库内的 GitHub Actions 文件。`--confirm` 适配较旧的 GitHub CLI；新版本仍接受此参数，但可能提示已弃用。建仓库命令在当前项目中添加 `origin`，推送命令只上传公开分支及它引用的文件，不上传其他本地分支。若已存在 `origin` 或同名远程仓库，先核对地址，不要直接覆盖或强制推送。这里不会自动开启 Pages；静态演示另见 [DEMO.md](DEMO.md)。

后续在 `github-public` 上开发并提交。配置你在 **GitHub Settings → Emails** 中看到的 `noreply` 邮箱，以关联个人贡献且不公开私人邮箱；如果不需要关联，可使用相同的通用身份。只设置本仓库，不影响其他项目：

```sh
git config --local user.name "SkyTrace contributors"
git config --local user.email "noreply@example.com"
git diff --cached
git log -1 --format=fuller
```

后续提交前仍检查私人数据，推送继续使用上面的显式分支命令。

## English

The prepared local `github-public` branch has an independent root commit with the generic identity `SkyTrace contributors <noreply@example.com>`. Push only that branch to remote `main` using the commands above. Local `main` retains the original development history; do not push all branches, mirror the repository, or merge that old history into the public branch.

Publication contains source, documentation, attributed public geography and fictional fixtures. It excludes runtime databases, personal exports, credentials, screenshots and local audit reports. Ignore rules do not protect files already tracked by Git; review staged changes and commit metadata before every update. Publishing the app does not back up private flight records.

Run each command from the project directory and resolve any failure before continuing. The login requests `workflow` scope for the included Actions files. `--confirm` supports older GitHub CLI versions and is deprecated but accepted by newer ones. Repository creation adds `origin`; the explicit push sends only the public branch. If the remote or repository already exists, verify its address instead of overwriting it. Pages deployment is a separate, manual step described in [DEMO.md](DEMO.md).

Continue development on `github-public`. For future commits, set a repository-local name and the exact GitHub-provided `noreply` address shown in **Settings → Emails**, or use the generic configuration above. Changing the configuration does not change existing commits.

References: [GitHub CLI repository creation](https://cli.github.com/manual/gh_repo_create), [GitHub commit email privacy](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address).
