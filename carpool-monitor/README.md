# 拼车监控工具 · 便携版

自动盯梢 [nai.pkppkq.bond](https://nai.pkppkq.bond/discord) 社区的「车头招募」，发现新拼车立刻通过 QQ 私聊推给你。

不用手动刷新，挂着就行。

## 功能

- 每 **1 分钟**拉取一次车头招募列表（`poll_interval` 可改）
- 只抓**车头发布**的招募（`role=driver`），求拼车的信息不会打扰你
- 发现新拼车，通过 OneBot（QQ 桥）私聊推送到指定 QQ：标题、人数、空位、价格、车队、车头、描述
- 自动选择浏览器：装了 Chrome 用 Chrome，没装用 Edge
- 便携：不装环境、不写注册表，解压即用
- 掉线自动重连、拉取失败 5 秒后重试、日志写入 `monitor.log`

## 工作原理

```
监控浏览器(CDP :9222) ── 在页面上下文 fetch /api/discord/carpool/listings?role=driver
        │
        ▼
carpool_monitor.py ── 对比 listing id，发现新条目
        │
        ▼
OneBot WS(:3001) ── SnowLuma QQ 桥 ── QQ 私聊推送给 target_qq
```

浏览器以 `--remote-debugging-port=9222` 启动并加载 Discord 页面，脚本通过 CDP 复用页面登录态请求接口，不需要额外登录或抓包。

## 前置要求

| 组件 | 说明 |
| --- | --- |
| Python 3 | 需要 `websockets` 包（一键安装会自动装） |
| Node.js 22.13+ | QQ 桥 SnowLuma 运行需要 |
| Chrome 或 Edge | 监控浏览器，有 Chrome 优先用 Chrome |
| QQ 客户端（NTQQ） | 并登录你要用来**发消息**的 QQ 号 |
| Discord 账号 | 能登录 nai.pkppkq.bond 的 Discord，需在指定服务器内 |
| SnowLuma QQ 桥 | 见本项目 Releases 的完整包（已内置 `qq桥/SnowLuma`） |

> QQ 桥体积较大且是第三方项目，本仓库不包含它。请到 Releases 下载「拼车监控工具-便携版-完整包.zip」，里面已经内置 `qq桥/SnowLuma`。

## 快速开始

1. 下载/克隆本仓库到任意目录
2. 用完整包的话这步可跳过；源码方式则把 SnowLuma 的 `dist`、`config`、`start-snowluma.bat` 等放到 `qq桥/SnowLuma/`
3. 双击 `一键安装.bat`（装 websockets、检查 Node，首次会自动生成 `config.json`）
4. 双击 `设置接收QQ.bat`，填**接收推送**的 QQ 号（监控开着会自动重启生效）
5. 双击 `启动QQ桥.bat`，浏览器打开 `http://localhost:5099`，用黑窗口里打印的初始密码登录 WebUI，接入 QQ 进程并登录**发消息**的 QQ 号
6. 双击 `启动拼车监控.bat`，在弹出的浏览器窗口登录 Discord
7. 保持 QQ 桥窗口、监控窗口和 QQ 开着，有新拼车就会收到私聊

更细的图文步骤见 [懒人教程.txt](懒人教程.txt)。

## 配置说明（config.json）

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `cdp_list` | `http://127.0.0.1:9222/json/list` | 监控浏览器 CDP 地址 |
| `onebot_ws` | `ws://127.0.0.1:3001` | QQ 桥 OneBot 正向 WebSocket 地址 |
| `onebot_token` | `monitor-token-change-me` | 必须与 QQ 桥配置 `qq桥/SnowLuma/config/onebot.json` 里的 `accessToken` 一致 |
| `target_qq` | `0` | 接收推送的 QQ 号（用 `设置接收QQ.bat` 填） |
| `poll_interval` | `60` | 拉取间隔，单位秒 |
| `log_file` | `monitor.log` | 日志文件名 |

发消息的 QQ 号不是在这里填的——QQ 桥 WebUI 里登录的是哪个 QQ，就用哪个号发。

## 目录结构

```
├─ carpool_monitor.py     监控主程序（CDP 拉取 + OneBot 推送）
├─ _keepawake.py          阻止系统休眠
├─ cdp_eval.py            在监控页面里执行 JS 的小工具（调试用）
├─ _apply_qq.ps1          设置接收 QQ 的脚本（被 设置接收QQ.bat 调用）
├─ config.example.json    配置示例，首次运行会复制成 config.json
├─ 一键安装.bat            安装依赖 + 检查 Node
├─ 安装依赖.bat            只装 websockets
├─ 设置接收QQ.bat          填接收消息的 QQ 号
├─ 启动QQ桥.bat            启动 SnowLuma QQ 桥
├─ 启动拼车监控.bat         启动浏览器 + 监控 + 防休眠
├─ 关闭拼车监控.bat         停掉监控相关进程
└─ 懒人教程.txt            手把手教程
```


## 手机 / 安卓使用（不用电脑）

手机端不需要 Chrome、Python 和 QQ 桥，装个支持油猴脚本的浏览器就行。

1. 安卓装带扩展的浏览器：狐猴浏览器 / Mises / Kiwi（任选）
2. 装 Tampermonkey（篡改猴）扩展
3. 装脚本：Tampermonkey 新建脚本，把 `carpool-remind.user.js` 全文粘进去保存；或在浏览器打开下面地址自动唤起安装
   - `https://raw.githubusercontent.com/gan1sjjs/nai-/main/carpool-monitor/carpool-remind.user.js`
   - `https://cdn.jsdelivr.net/gh/gan1sjjs/nai-@main/carpool-monitor/carpool-remind.user.js`（国内打不开 raw 时用这个）
4. 用这个浏览器登录 `nai.pkppkq.bond`，打开 `/discord` 拼车页
5. 页面右下角点「开启拼车通知」，允许通知权限
6. 页面挂着别关；把浏览器加进系统电池白名单 / 允许后台运行，关掉省电优化

脚本每 60 秒拉一次车头招募接口，发现新拼车弹提示 + 响铃 + 振动 + 推送到你设置的渠道，见过的 id 存在 localStorage，刷新不重复报。第一次打开时已有的拼车只记基线、不提醒。

**安卓推送**：安卓 Chrome 内核的浏览器不支持页面脚本直接弹系统通知（`new Notification` 在手机上不生效），所以推荐点页面右下角「推送设置」，填一个推送地址：
- **PushPlus（微信推送）**：微信扫码登录 pushplus.plus，复制那串 32 位 token 填进去，消息会从微信服务号推过来
- ntfy：手机装 ntfy App，订阅一个自定义主题，填 `https://ntfy.sh/你的主题`
- 飞书：建个只有自己的群，加群机器人，填它的 webhook 地址
- 钉钉 / 企业微信群机器人 webhook 也支持
保存后会立即发一条测试推送，成功会显示状态码。

注意：手机浏览器后台会节流，系统杀进程或冻结标签页时会漏提醒；想 24 小时稳就还是用电脑版或云端跑。

## 常见问题

- **没收到消息**：检查 `target_qq` 是否填对、QQ 桥窗口是否还在、WebUI 里 OneBot 是否已连、`onebot_token` 两边是否一致
- **Discord 掉登录**：在监控窗口里重新登录即可，脚本会自动重连
- **端口被占**：9222（浏览器调试）、3001（OneBot WS）、5099（WebUI）不要被其他程序占用
- **看是否正常拉取**：打开 `monitor.log`，每分钟会有一行 `poll ok`

## 免责声明

本项目仅用于个人学习与自动化实践，请遵守相关平台的服务条款，因使用产生的任何后果由使用者自行承担。
