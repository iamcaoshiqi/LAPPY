# Lappy

让干员陪你待在桌面上。Lappy 是一款《明日方舟》主题桌面陪伴应用，提供干员与时装选择、日程提醒和专注计时。

**[下载 Windows 版（x64）](https://github.com/iamcaoshiqi/LAPPY/releases/download/win-v0.1.33-r1/Lappy-0.1.33-Setup-x64.exe)** · **[下载 Mac 版](https://github.com/iamcaoshiqi/LAPPY/releases/tag/v0.1.30)** · [更新记录](https://github.com/iamcaoshiqi/LAPPY/releases) · [反馈问题](https://github.com/iamcaoshiqi/LAPPY/issues)

![Lappy 首页](docs/images/home.png)

## 下载与安装

### Windows（x64）

下载 [Lappy 0.1.33 安装包](https://github.com/iamcaoshiqi/LAPPY/releases/download/win-v0.1.33-r1/Lappy-0.1.33-Setup-x64.exe)，双击运行并按提示安装。此版本未签名，Windows 可能会显示「未知发布者」。

### macOS（Apple 芯片）

Mac 版为 **0.1.30**，适用于 **Apple 芯片 Mac（M1、M2、M3、M4 等）**。安装包已通过 Apple 公证并贴票。

1. 打开[下载页面](https://github.com/iamcaoshiqi/LAPPY/releases/tag/v0.1.30)，下载 `Lappy-0.1.30-arm64.dmg`。
2. 双击 DMG，将 `Lappy.app` 拖入「应用程序」。
3. 从「应用程序」打开 Lappy；首次启动时确认 macOS 的打开提示。

使用已安装的 Lappy 时，更新前先退出旧版本，再用新版本替换。下载页面中的 `Source code` 是开发源码；直接使用应用请选择 `.dmg` 文件。

## 可以做什么

- **桌面陪伴**：选择干员或时装，播放休息、互动、坐下和睡眠动作，拖动桌宠调整位置。
- **干员与时装**：浏览 21 个干员／时装条目，按职业筛选、搜索，并预览立绘和动作。
- **日程提醒**：创建单次或每日提醒，查看今日待办，通过桌宠气泡接收提醒。
- **专注计时**：通过拨尺设置时长，开始、暂停或继续专注，记录今日累计时间。
- **外观**：支持临光、夜半和跟随系统主题。

关闭主面板后，应用仍可在后台提供提醒；完全退出应用后不会送达提醒。

## 本地开发

需要 Git、Node.js **22.12.0 或更新版本**及 npm。

```sh
git clone https://github.com/iamcaoshiqi/LAPPY.git
cd LAPPY
npm ci
npm run dev
```

运行测试：

```sh
npm test
```

`main` 是当前开发基线，正式版本通过 Git 标签和 Releases 保存。`src/` 为应用源码，`资源/` 为运行所需资源，`tests/` 为测试，`docs/` 为开发记录。

安装包保存在 Releases，构建输出 `dist/` 和依赖 `node_modules/` 不提交到仓库。现有 `npm run dist` 配置使用维护者的 Developer ID 并开启自动公证，构建正式包需要相应的 macOS 签名与公证环境。

## 反馈

请在 [Issues](https://github.com/iamcaoshiqi/LAPPY/issues) 中描述遇到的问题，并附上 Lappy 版本、macOS 版本、芯片型号及复现步骤。截图中请遮挡个人信息。
