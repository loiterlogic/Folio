# Folio · 考研 List 刷词

面向考研人群的极简 List 刷词应用，支持四本独立词书、艾宾浩斯自动延后复习、分级熟记度、全部词表自由复习、A4 打印，以及 DeepSeek 驱动的「AI 考研精讲」与「短文教练」。

底部导航固定为四个页面：刷词、词表、教练、我的。复习日历不再是独立 tab，改由首页「本周节奏」卡片进入，页面左上角可返回首页。

## 本地运行

**环境要求：** Node.js 20+

```bash
pnpm install
pnpm dev
```

打开 http://localhost:3000 。开发模式下 Vite 由 Express 中间件托管，AI 接口与页面同源。

## AI 配置

1. 打开「我的 → 偏好设置 → AI 引擎」。
2. 填入 DeepSeek API Key（在 https://platform.deepseek.com/api_keys 获取）。
3. 模型固定为 **DeepSeek V4.1 Flash**（API id `deepseek-flash`），不再需要选择；旧版本存下的 `deepseek-chat` / `deepseek-reasoner` 会在启动时自动迁移。
4. 保存后即可使用：
   - 短文教练（底部「教练」）：默认从词书选 List，也可手动粘贴词表，生成 100% 覆盖短文并逐句批改；
   - 刷词页右上角「教练」：把当前 List 直接交给教练；
   - 词表/搜索中的「AI 精讲」：词源、考点、搭配、近义词与例句。

API Key 只保存在当前浏览器的 localStorage，不会写入学习进度备份；生成请求经由本地 Express 服务转发到 DeepSeek，不会把 Key 暴露给前端构建产物。

## 短文教练（Agent）

把 `/mnt/shared/20_Study/考研/英一/RULES.md` 的本地工作规则搬进 App，形成四步闭环：

1. **词表**：默认直接选词书里的 List（自动取下一个待学 List）；也可粘贴「单词 词性 释义」行，自动去重并分配 `W0001…` 全局编号，跳过表头、页码等噪声行。
2. **短文**：按档位密度反推长度（L3 约 8.5%），单篇目标词硬上限 45，超出**真的会拆成多篇**（单轮上限 8 篇），每篇按自己的词数单独定长度。生成后逐词核对覆盖，同族派生（radiation ≠ radiate）不算覆盖；未命中会自动**重写一次**（只带漏掉的词），仍失败才标红。
3. **批改**：逐句裸译提交后才给参考译文；5 分制加权评分（核心句 ×2），错因标签 V/C/S/N/O/R/T/M/E，并给出 Top3 可操作建议与重点词。词是否「薄弱」由**它所在那句的错因**决定（V/C/M），不再看模型给的重点词列表。
4. **档案**：每轮记录得分与判档；连续两轮达到本档上沿升一级，单轮跌破本档下沿 −5 降一级（L0–L5），有效句子少于 3 句不调档。只保留最近 5 篇正文，更早的只留得分与标题。

**生成不是一次性的**：每轮开头会按档位与上一轮错因生成一份 `AgentBrief`（平均句长、每 200 词句数、目标词密度、必须用到的句式、上轮主要错因），这些数值会真的写进 prompt，而不是只传一个 `L3` 标签。

规则实现集中在 `src/utils/agentRules.ts`（可单测），提示词在 `server/aiService.ts`，页面在 `src/components/AgentView.tsx`，设计说明见 `docs/agent-design.md`。教练档案独立存于 localStorage（`folio_agent_profile_v1`），与刷词进度互不影响。

## 常用命令

```bash
pnpm dev       # 开发服务器（Express + Vite 中间件）
pnpm build     # 生产构建到 dist/
pnpm start     # 以生产模式启动，服务 dist/ 与 AI 接口
pnpm lint      # TypeScript 类型检查
pnpm test      # Node 原生测试（学习引擎 + 教练规则 + AI 服务）
pnpm brand     # 从 public/folio-icon.svg 重新生成全部位图品牌素材
```

## 品牌素材

`public/folio-icon.svg` 是唯一母版。所有位图都由它派生，改完 logo 跑一次 `pnpm brand` 即可：

| 产物 | 位置 |
|---|---|
| Android 传统图标 / 圆形图标 / 自适应前景（5 档密度） | `android/app/src/main/res/mipmap-*/` |
| Android 12 以前的全屏启动图（横竖屏 × 5 档密度） | `android/app/src/main/res/drawable*/splash.png` |
| iOS 主屏图标、PWA 192/512/maskable | `public/apple-touch-icon.png`、`public/icon-*.png` |
| 社交分享卡 1200×630 | `public/og-cover.png` |
| PWA manifest | `public/manifest.webmanifest` |

生成脚本依赖 `rsvg-convert`（`apt install librsvg2-bin`）。Android 12+ 的启动页走 `values-v31/styles.xml` 里的 `windowSplashScreenAnimatedIcon`，不再使用那张全屏 PNG。

`pnpm build:android` 会在 `cap sync` 之后清掉只对浏览器有意义的素材（分享卡、PWA 图标），避免把约 150KB 用不上的图打进 APK。

### 插画与徽章

`src/assets/brand/` 下的 SVG 由 AI Studio 的生成页产出，都是纯矢量，随字号无损缩放：

| 文件 | 用在哪 |
|---|---|
| `empty-{passage,grading,checkin,words}.svg` | 空状态插画，经 `src/components/EmptyState.tsx` 统一渲染 |
| `spine-{core,mid,low,full}.svg` | 四本词书的书脊徽记，用在词书选择列表 |
| `badge-{7,30,100,mastery}.svg` | 里程碑徽章，用在「我的 → 里程碑」 |
| `hero-card@{1,2}x.jpg` | 首页英雄卡与「今日学习概览」的布面书封底图 |

反馈邮箱与微信赞赏码在 `src/components/AboutSheet.tsx`：邮箱是 `FEEDBACK_EMAIL` 常量，赞赏码是 `public/donate-wechat.png`（640×640，纯白底，二维码外留了约 4 个模块的静区）。换码时直接覆盖这个文件即可，不需要改代码。

英雄卡底图由 `node scripts/render-hardcover.mjs` 从 `tools/hardcover-studio.html` 的无头截图导出（画布是程序化生成，必须真浏览器渲染）。中文衬线子集由 `python3 scripts/subset-cjk-serif.py` 生成，改动中文文案后需要重跑。


## 技术栈

React 19 · Vite 8 · Tailwind CSS 4 · Express 4 · TypeScript · DeepSeek Chat Completions API

## 打包 Android APK

项目已集成 Capacitor 9，Web 资源会直接打进 Android WebView。

**环境：** JDK 21、Android SDK Platform 37 / Build-Tools 37.0.0、Android Studio（可选）。

```bash
pnpm build:android   # 以 VITE_AI_DIRECT 模式构建前端，并同步到 android/
pnpm android:open     # 用 Android Studio 打开 android/，Build → Build APK(s)
# 或纯命令行：
pnpm android:apk      # 产出 android/app/build/outputs/apk/debug/app-debug.apk
```

说明：
- Android 版本使用 `VITE_AI_DIRECT=true`，AI 请求由 WebView 直连 DeepSeek（DeepSeek 已支持 CORS），无需自建服务器。
- 发布版需在 `android/app/build.gradle` 配置签名后执行 `./gradlew assembleRelease`。
- 调试包可直接安装：`adb install -r release/Folio-1.0.3-debug.apk`（仓库内已生成一份）。
- 支持深链直达页面：`index.html?view=agent|calendar|allWords|profile`。
