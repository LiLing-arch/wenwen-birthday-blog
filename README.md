# 祝问问生日快乐 · 千禧年博客

一个仿千禧年（2000 年代）博客风格的生日网站：**仿 Windows XP 桌面 → 双击「生日快乐博客」图标 → 开屏「祝问问生日快乐」→ 进入红金喜庆的博客主页**，朋友们可以在里面上传照片、写留言、抽签、听生日歌。

## 🟢 线上地址

**https://c2h2ffr4vy-a11y.github.io/wenwen-birthday-blog/**

（GitHub Pages 发布，来源＝`main` 分支根目录；往仓库推一次代码就会自动重新发布）

直达参数：`?auto=blog` 直接进博客 ｜ `?auto=blog&fast=1` 跳过开屏 ｜ `?auto=blog&fast=1#post-guest` 直接到留言簿

---

## 一、怎么打开

**方式 1（最简单）**：双击 `index.html`，用 Edge / Chrome 打开即可。全程离线，不联网也能用（此时数据存在本机浏览器里）。

**方式 2（推荐给朋友）**：**https://c2h2ffr4vy-a11y.github.io/wenwen-birthday-blog/** —— GitHub Pages 发布，任何人打开都能留言传图、看到别人的留言。

**方式 3**：把 `site/` 目录上传到任意静态托管（GitHub Pages / Vercel / Netlify / 腾讯云 COS 静态托管）。

### 几个实用的网址参数

| 网址 | 作用 |
|---|---|
| `index.html` | 正常流程：桌面 → 双击图标 → 开屏 → 进博客 |
| `index.html?auto=blog` | 打开就直接进博客窗口（跳过桌面） |
| `index.html?auto=blog&fast=1` | 跳过开屏动画，直接看到博客（做分享链接用） |
| `index.html?auto=blog&fast=1#post-guest` | 直接定位到留言簿 |

---

## 二、页面里有什么

**桌面**
- 蓝天绿丘壁纸、XP 风格任务栏、实时时钟、「开始」菜单
- 6 个桌面图标：**生日快乐博客**（主入口）、问问音乐盒、留言簿、生日蛋糕、我的电脑、回收站
- 博客以 XP 窗口形式打开：可拖动、最小化、最大化、关闭

**开屏**
- 红金放射光背景 + 摇动的灯笼 + 中国结
- 载入进度条（正在铺红地毯 / 正在挂灯笼 / 正在烤蛋糕…）
- 金色大字「祝问问生日快乐」，点「进入博客」才进

**博客主页**
- 左右红锦缎竖栏，写着「祝问问生日快乐」和「HAPPY BIRTHDAY · WENWEN」
- 顶部横幅：彩灯、窗花、灯笼、滚动跑马灯
- 左栏：个人档案、导航菜单、**音乐盒**、访问统计、友情链接、88×31 招租广告位
- 正文六篇：寿星驾到 / 相片簿 / 留言簿 / 抽签许愿 / 关于问问 / 鸣谢名单

**互动组件**
1. **留言簿** —— 填名字、选头像表情、选祝福标签、写留言、配最多 3 张图；提交后撒彩纸、弹提示，并存进本机
2. **相片簿** —— 点击或拖拽上传照片，自动压缩到 1000px 内，缩略图网格 + 点击放大看图，可单张删除
3. **问问音乐盒** —— 5 首怀旧旋律（生日快乐 / 两只老虎 / 小星星 / 欢乐颂 / 新年好），全部用 WebAudio 芯片合成，没有音频文件；桌面另有独立音乐盒窗口
4. **抽签许愿** —— 10 支签，随机出运势和祝福
5. **一键许愿 / 播放生日歌 / 回到顶部 / 彩蛋** —— 点一下就有反馈
6. **飘落特效** —— 红灯笼、「福」字、金币持续飘落；许愿和提交留言时放彩纸
7. **访问统计** —— 今日访客 / 总访问量 / 第几位访客，数字滚动

---

## 三、数据存在哪里（已接入 Supabase 云端）

**留言和照片现在存在 Supabase 云端，所有访客互相可见。**

| 项目 | 值 |
|---|---|
| Supabase 项目 | https://supabase.com/dashboard/project/tmmrulmymzffrmnkozvd |
| 组织 / 项目 | WenwenBirthday / wenwen-birthday-blog（Asia-Pacific 区域，Free 计划） |
| API 地址 | `https://tmmrulmymzffrmnkozvd.supabase.co` |
| 前端公钥 | `sb_publishable_hiPnOUgd78SlvRv5ELAtMg_vq28jHdo`（**publishable key，本来就是给前端用的，可以公开**） |
| 照片存储桶 | `birthday-photos`（公开读） |

> ⚠️ `secret key`（`sb_secret_...`）**不要**给前端，也不要发到聊天里。本项目全程只用了 publishable key。

### 数据表

| 表 | 用途 | 关键字段 |
|---|---|---|
| `messages` | 留言 | `id` / `name` / `face` / `tag` / `body` / `author_id` / `created_at` |
| `photos` | 留言配图 + 相片簿 | `id` / `path` / `kind`(msg\|album) / `message_id` / `author_id` |
| `visit_counter` | 访问计数（单行） | `visits` / `today` / `today_count` |
| `bump_counter()` | 计数自增函数（RPC） | — |

建表 / RLS / 存储桶 / 授权的完整脚本在 **`supabase/schema.sql`**，可重复执行（全部幂等）。

### 权限规则（RLS）

- 任何人**可读**全部留言和照片
- 任何人**可写**自己的留言和照片
- **只有作者本人能删**：前端会带一个自定义头 `x-author-id`（存在各自浏览器里的随机标识），SQL 策略用 `current_setting('request.headers')` 校验，所以别人的留言你删不掉
- 存储对象路径统一是 `<作者标识>/…`，所以也只能删自己的照片

### 断网兜底

云端请求失败时（断网 / Supabase 挂了），前端会自动退回本地模式：留言和照片存进浏览器 `localStorage` / `IndexedDB`，页面顶部的小标会变成「⚠ 云端没连上，已切回本地模式」。联网后刷新即恢复云端。

### 自己看数据

- Supabase Dashboard → **Table Editor** 看 `messages` / `photos` 的实时内容
- **Storage → birthday-photos** 看所有照片
- Dashboard → SQL Editor 可以手动改数据

### 想换成自己的 Supabase

1. 新建项目（免费版即可），把 **Settings → API → Publishable key** 和 **Project URL** 拿到
2. 在 SQL Editor 跑一遍 `supabase/schema.sql`
3. 把 `assets/js/app.js` 顶部 `const SUPABASE = {...}` 里的 `url` 和 `key` 换掉
4. 重新部署即可

---

## 四、想改点什么

> **改完怎么上线**：本地这份是主副本。把改动推到 GitHub 仓库 `c2h2ffr4vy-a11y/wenwen-birthday-blog` 的 `main` 分支即可，Pages 会自动重新发布（一般 1 分钟内生效）。
> 直接用网页端「Add file → Upload files」覆盖对应文件即可；文件多的话告诉我，我用 GitHub 连接器推。

| 想改 | 改哪里 |
|---|---|
| 生日日期（倒计时） | `app.js` → `initBlog()` 里的 `new Date(now.getFullYear(), 11, 21)`，12 月 21 日 |
| 开屏大字 / 副标题 | `index.html` → `<template id="tpl-splash">` |
| 博客标题、横幅、跑马灯 | `index.html` → `<template id="tpl-blog">` 里的 `.banner-title`、`.banner-sub`、`.marquee` |
| 祝福语列表 | `app.js` → `WISHES` |
| 抽签签文 | `app.js` → `FORTUNES` |
| 曲目 | `app.js` → `TRACKS`（音符用 `'C4'`、`'G3'` 这种写法，`.` 后面是八度） |
| 主色（红/金/粉） | `assets/css/style.css` 顶部 `:root` 里的变量 |
| 桌面图标 | `index.html` → `<svg>` 图标库里的 `#i-blog` 等符号 |

---

## 五、目录结构

```
生日快乐问问/
├─ index.html              桌面 + 开屏 + 博客（含全部 SVG 图标与模板）
├─ assets/
│  ├─ css/style.css        全部样式（桌面/窗口/开屏/博客/响应式）
│  └─ js/app.js            窗口管理、留言簿、相片簿、音乐盒、特效
└─ README.md               本文件
```

没有任何第三方依赖，没有构建步骤，改完刷新即可。

---

## 六、兼容性

- Chrome / Edge / Firefox / Safari 最新版均可
- 手机浏览器会自动隐藏左右红锦缎竖栏、把正文排到侧栏前面
- 声音需要用户先有一次点击（浏览器自动播放限制），进博客后点「播放生日歌」即有声音
