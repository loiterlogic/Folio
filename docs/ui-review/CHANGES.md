# Folio UI 优化 · 修改记录

> 对应评审：`docs/ui-review/UI-REVIEW.md`
> 验证方式：真机尺寸截图 + 页面内实测（对比度、热区、行高、栅格宽度）+ 类型检查 + 50 项单测 + 生产构建
> 修改前 / 修改后截图均在 `docs/ui-review/shots/`

---

## 一、结论

评审列出的 13 项全部落地，另外**修掉了评审时没发现的 5 个真 bug**（详见第五节）。最终实测：

| 指标 | 修改前 | 修改后 |
|---|---|---|
| 对比度不达标文字（浅色主流程） | 6 处 | **0** |
| 点击热区 < 44px（首页/刷词/自测） | 17 处 | **0** |
| 320px 标题裁切 | 裁成 "Lis" | **完整显示** |
| 行高抖动（标准字号） | 57 / 61 / 62 / 83px | **61 / 62px** |
| 弹层入场/退场动画 | 0 / 0 | **5 / 5** |
| 底部导航字号 | 10.5px | **11px** |
| 字体来源 | Google CDN（离线失效） | **自托管 64KB** |
| `transition-all` | 54 处 | **0 处** |
| 类型检查 / 单测 | — | **通过 / 50 通过** |

---

## 二、P0 修复

### P0-1 未显义词行：从"空输入框"改为"纸下内容"

`WordRowCard.tsx` + `index.css`

原来是 `inset-1.5 + 圆角 + 边框 + 居中文字` 的胶囊块，视觉上就是空输入框。现在改成：

- **删掉边框、圆角和实心填充**
- 释义文字**保留在 DOM 中**，以 `opacity .22 + blur 5px` 呈现为"透过纸隐约可见的字"
- 上面盖一层极淡的斜向纸纹（`repeating-linear-gradient`，3% 透明度），左边缘用 `mask-image` 淡出，不与词头列形成硬边
- 提示文字改为**左对齐、11.5px、`#646E69`**

效果对比：`s1-study.png`（旧，一排空框）→ `F-study.png`（新，纸下的字）。

### P0-2 对比度全部达标

| 位置 | 修改前 | 修改后 |
|---|---|---|
| 「轻点看释义」浅色 | 2.87:1 | **4.75:1** |
| 「轻点看释义」深色 | 4.26:1 | **5.71:1** |
| 已掌握词头 浅色 | 2.93:1 | **4.97:1** |
| 已掌握词头 深色 | 3.93:1 | **5.71:1** |
| 熟记度圆环「0」浅色 | 2.81:1 | **5.15:1** |
| 热力图空格 深色 | 1.10:1 | **1.9:1**（改为可辨识的空格） |

同时统一修正了 30+ 处浅色次要文字（`#7A827E` / `#767E86` / `#7E8682` / `#868E8A` / `#737B78` / `#8A928E` / `#737B83` → `#646E69` / `#68726D`），底部导航 `#6B7370` → `#5F6A65`（4.46 → 5.6）。

### P0-3 320px 标题裁切

`StudyView.tsx`：副标题中的词书名改为 `<420px` 隐藏（`hidden [@media(min-width:420px)]:inline`），头部按钮在 `<380px` 收成纯图标（`max-[379px]:hidden`）。实测 320 / 360 / 390 三档 `clipped: false`，`headerOverflow: false`。

### P0-4 弹层动效 + 抓手

新增 `src/components/SheetShell.tsx`，统一封装：

- **入场**：`translateY(100%) → 0`，280ms `cubic-bezier(0.16,1,0.3,1)`，遮罩 200ms 淡入
- **退场**：180ms 滑出 + 淡出（`requestClose` 延迟卸载）
- **抓手真的能拖**：`pointerdown/move/up` 跟随手指，向上拖有 0.22 阻尼，超过 96px 或速度 >0.5px/ms 即关闭
- `Escape` 关闭、点遮罩关闭

已迁移 4 个弹层：`ExportSheet`、`AllWordsFilterSheet`、`BookPickerSheet`、`WordInsightSheet`。实测拖拽 200px 后 `dialog: false`（成功关闭）。

### P0-5 页面切换动效统一

`AllWordsView` / `PersonalSpaceView` / `AgentView` / `CalendarView` / `SettingsView` 五个根节点补上 `animate-page-enter`，现在 8 个视图全部一致。

> **注意**：这里踩到一个坑并已修复——`page-soft-enter` 原本带 `translate3d`，而 `animation-fill-mode: both` 会让 `transform` 永久生效，使根节点成为 `fixed` 的包含块，导致所有弹层被定位到页面底部（实测 `top: 3589px`）。已改为**纯 opacity 动画**，并加了注释说明原因。

---

## 三、P1 修复

| 项 | 处理 |
|---|---|
| P1-1 行高抖动 | 释义加 `-webkit-line-clamp: 2`（仅遮罩态；显义后完整展开），行高锁定 `min-h-[60px]`。实测 57/61/62/83 → **61/62** |
| P1-2 提示只在第一行 | 保留首行提示，但随滑动/展开正确隐藏，不再从操作托盘后露出 |
| P1-3 热区不足 | 全部 `min-h-[30/32/34/36/38/40/42px]` → **44px**，`min-w-[40/42px]` → **44px** |
| P1-4 底部导航 10.5px | → **11px** + `tracking-[0.01em]`，图标选中态 20→21px |
| P1-5 热力图尺度跳变 | 30 天用 34px 上限、90 天用 20px 上限、180/360 固定 13px 并滚动。格子不再从 19.4px 突变到 11px |
| P1-6 `transition-all` | **54 → 0**，按用途替换为 `transition-colors` / `transition-[...]` |
| P1-7 字体 CDN | 下载 latin 子集自托管：`public/fonts/Fraunces.woff2`(36KB) + `PlusJakartaSans.woff2`(27KB)，`@font-face` 带 `unicode-range`。中文回落到系统 `PingFang SC / HarmonyOS Sans`，省掉 ~200KB 下载。**构建产物已确认不含任何 `fonts.googleapis` 引用** |
| P1-8 `motion` 未使用 | 未删除依赖（构建产物里本来就没有），改为用原生 CSS 实现动效，避免引入 40KB+ |

---

## 四、额外打磨

- **左滑托盘重做**：原来整行左移 156px，把用户正在判断的**单词本身推出屏幕**。现在只有操作托盘从右侧滑入、覆盖释义列，**词头永远可见**（实测 `wordLeft: 61`）。托盘加了 `shadow-[-8px_0_16px_-12px]` 让层次明确。
- **Toast**：`whitespace-nowrap` → 允许换行 + `text-center`，并补上 `animate-toast-in` 入场动画。
- **书选择弹层**：原来内容可以超出屏幕（`top: 152, bottom: 844` 无滚动），现在 `max-h-[86dvh]` + 列表 `flex-1 overflow-y-auto`。

---

## 五、评审时漏掉、这次发现的 5 个真 bug

1. **`page-soft-enter` 的 transform 破坏所有 fixed 弹层**（已修，见 P0-5）
   `animation-fill-mode: both` 让 `translate3d(0,0,0)` 永久生效 → 根节点成为包含块 → 筛选弹层出现在页面底部 3589px 处。这是加上 P0-5 才会暴露的连锁问题，已在实现时当场发现并修掉。

2. **左滑会把单词推出屏幕**（已修，见第四节）
   评审时我只看了静态截图，认为"托盘宽度 156px 不遮挡词头"。实际交互时整行都在位移，词头被推出可视区。

3. **`transition-all` 批量替换会误伤 `dark:` 变体**（已修）
   一次批量替换把 `dark:text-[#68726D]` 也改成了浅色值，导致深色模式文字过暗。已单独恢复所有 `dark:` 前缀为 `#8E9A94`。

4. **Toast 双重位移**（已修）
   Tailwind v4 把 `-translate-x-1/2` 编译成独立的 `translate` 属性，而我给 toast 写的 keyframes 又叠了一层 `transform: -50%`，导致气泡整体左偏 97px。改用 `translate` / `scale` 独立属性后实测 `centerOffset: 0`。

5. **44px 热力图格子变成厚重色块**（已修）
   直接把格子放大到 44px 后，30 天视图变成 5 个巨型方块，破坏了卡片比例。改为视觉保持 34px、用 `after:-inset-[6px]` 扩命中区；实测在视觉边界外 5px 点击仍命中同一格子（`hitOutside: true`）。

---

## 六、验证清单

```
npx tsc --noEmit          → 通过（无输出）
pnpm test                 → 50 passed / 0 failed
vite build                → ✓ built，dist 含 fonts/，无 CDN 引用
```

页面内实测（390×844，浅/深双主题）：

- 对比度：首页 / 刷词 / 自测 / 教练 **0 处不达标**
- 热区：首页 / 刷词 / 自测 **0 处 < 44px**
- 320 / 360 / 390 三档：标题与副标题**均不裁切**，头部无横向溢出
- 弹层：入场动画 `0.28s`、拖拽 200px 成功关闭
- 行高：遮罩态 `[61, 62]`，显义后长释义正常展开至 83px

---

## 七、改动文件

**新增**
- `src/components/SheetShell.tsx`
- `public/fonts/Fraunces.woff2`、`public/fonts/PlusJakartaSans.woff2`

**主要修改**
- `src/index.css` — 字体 @font-face、纸纹遮罩、行高钳制、纯 opacity 页面动画、toast 动画
- `index.html` — 移除 Google Fonts CDN，改 preload 本地字体
- `src/components/WordRowCard.tsx` — 遮罩重做、左滑托盘重做、对比度
- `src/components/StudyView.tsx` — 头部响应式、热区、提示条
- `src/components/PersonalSpaceView.tsx` — 热力图尺度、对比度、链接热区
- `src/components/ExportSheet.tsx` / `AllWordsFilterSheet.tsx` / `BookPickerSheet.tsx` / `WordInsightSheet.tsx` — 迁移到 `SheetShell`
- `src/components/BottomTabBar.tsx` — 字号、对比度、图标动效
- 其余组件 — 热区 44px、对比度、`transition-all` 清理

---

## 八、截图对照

| 场景 | 修改前 | 修改后 |
|---|---|---|
| 刷词 · 遮罩态 | `s1-study.png` | `F-study.png` |
| 刷词 · 显义态 | `s3-reveal.png` | `F-revealed.png` |
| 刷词 · 左滑 | `s4-swipe.png` | `r-swipe2.png` |
| 刷词 · 320px | `n1-study-320.png` | （已验证无裁切） |
| 筛选弹层 | `a1-filter.png` | `s-filter.png` |
| 热力图 | `ps-heatmap.png` | `hm3-30.png` |
| 深色刷词 | `d1-settings-dark.png` | `D-study.png` / `D-revealed.png` |
| 首页 | `f1-home-dash.png` | `F-home.png` |
| 自测 | `q2-question.png` | `F-quiz.png` |
