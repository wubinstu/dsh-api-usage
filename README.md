# dsh-api-usage

一个可扩展的 DSH Web GUI 用量看板：把常用 API Provider 添加为可排序卡片，输入框下方的胶囊显示与卡片对应的余额 / 订阅摘要，点击展开详细额度与重置时间。

内置 **DeepSeek**、**StepFun**、**OpenCode Go** 和 **GLM**（智谱 Coding Plan），同时支持通过 JSON 配置新增自定义 Provider。

## 功能

- 首次使用（包括从旧版本升级）显示空的 `1×1` 面板和 `无提供商` 胶囊；点击胶囊或空位里的 `+` 打开添加目录。
- 最多添加 6 个 Provider，卡片按数量自动排成 `1×1`、`2×1`、`3×1`、`2×2` 或 `3×2`；支持前移、后移、移除及手动固定胶囊，编号随位置临时计算。
- 添加目录由内置 Provider、`providers.json` 的有效自定义定义和 DSH 已配置的 Provider 路由检测结果组成；展示 Key 是否检测到、DSH 路由是否可用。未检测到 Key 的 Provider 仍可添加，没有查询模板的 DSH Provider 不会列出。
- 状态条（胶囊）与面板卡片一一对应：
  - 面板为空：显示 `[图标] 无提供商`，点击打开空面板。
  - 自动模式：只在已添加卡片中按当前模型 / provider 匹配，不匹配时显示 `API 用量 · 未匹配`，不会回退到第一张卡片。
  - 手动模式：固定到用户选择的卡片，标题行提供 `恢复自动`；手动选中的卡片被移除后自动回到自动模式。
  - DeepSeek 与 GLM 匹配时保留高峰 / 低谷标签。
- 点击状态条展开看板，面板通过 document portal 渲染，并以胶囊中线居中、在视口边缘夹紧；不影响输入框布局，支持 Escape 与点击外部关闭。
- 每张卡片：
  - 仅显示 Provider 名称作为标题，摘要只保留在状态条中，避免重复。
  - 余额行、套餐 / 账户文字信息。
  - 订阅窗口进度条，显示已用 / 剩余百分比，并按 Provider 补充额度明细、重置时间与倒计时；所有明细统一为左侧标题、右侧内容的右对齐两列布局，时间与倒计时按完整词块换行，同行卡片等高。
  - 限流状态单独提示；自定义配置或偏好设置错误在面板内提示，不影响其他 Provider。
- DeepSeek：官方账户余额，支持 CNY / USD 多币种确定性选择；按北京时间显示高峰 / 低谷与下一时段倒计时。
- StepFun：官方账户余额 + Step Plan 套餐 / 加油包用量；额度标题行直接显示 `用 x 剩 y%`，明细先显示当前峰谷时段与下一时段倒计时，再显示重置 / 到期时间；余额与套餐部分失败互不影响。
- OpenCode Go：查询 `5 小时`、`7 天`、`1 个月` 三组额度与重置时间；重置时间显示为月/日 时:分，不显示年份。
- GLM：查询智谱 Coding Plan 的 `5 小时` 与 `7 天` 额度，状态条显示 5 小时剩余百分比并保留峰谷标签；其余明细显示已用百分比、重置时间和当前时段。
- 每 60 秒自动刷新，也可手动刷新；请求可取消，过期响应不会覆盖新状态。
- 加载、未找到 Key、查询失败、暂不可用等状态明确区分，不把未知数据显示为 `0`。

## 面板、卡片与状态条

### 首次使用与持久化

- 无论新安装还是升级，首次使用都从空 `1×1` 面板开始，不迁移旧版本的三格状态。
- 面板只保存已添加 Provider 的有序 ID、胶囊自动 / 手动模式及手动固定的 Provider ID，不保存编号、布局行列或余额快照。
- 偏好写入 `$DSH_HOME/api-usage/preferences.json`；未设置 `DSH_HOME` 时为 `~/.dsh/api-usage/preferences.json`。文件写入采用临时文件加原子替换。
- 偏好文件不存在时使用空面板默认值；文件损坏或校验失败时回退默认值并在面板中提示，删除该文件即可重置面板。

```json
{
  "version": 1,
  "selectedIds": ["deepseek", "stepfun"],
  "pillMode": "auto",
  "manualProviderId": null
}
```

`pillMode` 为 `auto` 或 `manual`；`manual` 时 `manualProviderId` 必须是已选择的 Provider。`selectedIds` 最多 6 项且不能重复。

### 添加与 Provider 检测

- 添加目录包含四个内置 Provider、`providers.json` 中通过校验的自定义 Provider，以及 DSH `llm.listProviders()` 返回的路由，用来检测目录项是否已被 DSH 配置。
- 目录项分别显示 Key 检测（已检测到 / 未检测到 / 无需 Key / 状态未知）和 DSH 路由（可用 / 不可用 / 状态未知）。
- 未检测到 Key 的 Provider 仍可添加，展开后显示 `未找到 API Key`；没有对应查询模板的 DSH Provider 不会进入可添加目录。
- 只有已添加的 Provider 会发起余额 / 用量 HTTP 查询；目录检测只检查凭据是否存在以及 DSH 路由元数据，不把 Key 返回浏览器。
- 重复添加同一 Provider、继续添加第 7 个 Provider 会被阻止；目录达到 6 个时显示上限提示。

### 自动布局与卡片操作

| 已添加卡片数 | 自动布局（行 × 列） |
|---|---|
| 0 / 1 | `1×1` |
| 2 | `2×1` |
| 3 | `3×1` |
| 4 | `2×2` |
| 5 / 6 | `3×2` |

- 每个位置保留 `1`～`6` 的编号；删除后编号从前向后顺延补位。
- 卡片标题栏提供前移 `←`、后移 `→`、固定到胶囊（已手动固定时显示为已选择）和移除操作；卡片顺序就是状态条匹配与面板展示顺序。
- 5 张卡片时 `3×2` 的最后一个位置保留为空格，显示编号与 `+` 添加入口；达到 6 张后不能再添加。
- 手动固定胶囊后，面板标题行会显示 `恢复自动`；手动选中的卡片被移除时自动回退到自动模式，若面板同时为空则胶囊回到 `无提供商`。

### 状态条规则

- 状态条始终可从页面访问：面板为空时显示图标和 `无提供商`（悬停提示 `当前无提供商，请先添加一个提供商`），不会因为面板为空而隐藏入口。
- 自动模式只匹配已添加卡片；当前模型的 provider / model 没有对应卡片时显示 `API 用量 · 未匹配`。
- 手动模式固定显示已选择的卡片；即使当前输入模型切换，胶囊也不改变。
- 卡片已保存但对应 Provider 定义（例如自定义 Provider 配置被删除）不可用时，卡片显示 `Provider 定义不可用`，胶囊使用该状态作为标题，不重复拼接状态文字；用户可移除该卡片恢复。
- 凭证缺失、查询失败、加载中按卡片状态显示简短提示；错误不会把未知余额或百分比显示为 `0`。

## 环境要求

- DSH `>=0.3.0-rc.1 <0.4.0`
- DSH Web GUI
- Node.js 22+（仅开发与 Release 构建需要）

当前运行版本为 DSH `0.3.0-rc.3`。

## 安装

### 使用 GitHub Release 预构建包

推荐使用固定文件名的 Release 包，便于 dshmarket 按语义版本检查和更新：

```text
https://github.com/wubinstu/dsh-api-usage/releases/latest/download/dsh-api-usage.tgz
```

在 DSH 插件管理中粘贴上面的地址安装，然后重启 Web GUI。

### 使用 GitHub 仓库源

```text
https://github.com/wubinstu/dsh-api-usage
```

直接安装 GitHub 仓库源时，dshmarket 会按 commit 跟踪更新，更新目标可能显示为提交哈希而不是语义版本；需要语义版本更新提示时请使用 Release 包。

## API Key

插件按以下顺序查找内置 Provider 的 Key：

1. 环境变量：
   - DeepSeek：`DEEPSEEK_API_KEY` / `DSHA_DEEPSEEK_OFFICIAL_API_KEY`
   - StepFun：`STEPFUN_API_KEY` / `STEP_API_KEY`
   - OpenCode Go：`OPENCODE_GO_API_KEY`
   - GLM：`ZAI_CODING_CN_API_KEY`（兼容 `ZAI_CODING_API_KEY`、`ZHIPU_API_KEY`、`ZAI_API_KEY`、`GLM_API_KEY`）
2. DSH `credentials` 服务
3. `$DSH_HOME/.credentials.yaml` 的 `refs:` 兼容回退

DeepSeek 还会优先读取当前 profile 中官方 `llm-deepseek` 插件声明的 `apiKeyEnv` 引用。

自定义 Provider 的 `keys` 填写的也是这些凭据引用名，而不是 Key 明文。插件不会把 Key 写入配置文件，也不会把 Key 返回给客户端。

## 显示规则

### 余额颜色

- `> 50`：绿色
- `10 < 余额 ≤ 50`：黄色
- `≤ 10`：红色
- 未知、未找到 Key、加载中：灰色

### 额度颜色

按剩余百分比显示：

- `≥ 30%`：绿色
- `≥ 10%`：黄色
- `< 10%`：红色
- 未知：灰色，不会推断为“不限量”
- `status` 为限流时：红色，并显示限流标记

### DeepSeek 峰谷规则

高峰时间为北京时间（Asia/Shanghai）：

- 周一至周五 `09:00–12:00`
- 周一至周五 `14:00–18:00`
- 中国法定节假日与周末全天为低谷

规则来源：[DeepSeek 官方定价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)。

插件内置 2026、2027 年中国法定节假日日历。未收录的年份会显示“时段未知”，跨年下一时段无法可靠计算时会明确显示“下一时段日历未收录”。

### StepFun 峰谷规则

StepFun 按官方分时扣减规则显示当前时段：

- 高峰：北京时间周一至周五 `09:00–12:00`、`14:00–18:00`
- 低谷：上述高峰时段以外的全部时间（含周末）
- 该规则按周一至周五表述，不套用中国法定节假日例外
- 部分历史订阅不受分时扣减规则约束；插件仍按官方当前时段显示，历史订阅用户可忽略面板中的峰谷信息

规则来源：[StepFun 套餐与计费](https://platform.stepfun.com/docs/zh/step-plan/pricing)。

### GLM 峰谷规则

GLM 按智谱 Coding Plan 的官方分时扣减规则显示当前时段：

- 高峰：北京时间周一至周五 `14:00–18:00`
- 低谷：上述高峰时段以外的全部时间（含周末）
- 该规则按周一至周五表述，不套用中国法定节假日例外
- 5 小时额度在请求消耗 5 小时后动态刷新，7 天周额度自套餐下单时起按 7 天周期刷新；面板的重置时间以接口返回的 `nextResetTime` 为准

规则来源：[GLM Coding Plan 套餐概览](https://docs.bigmodel.cn/cn/coding-plan/overview)。

> 升级提示：GLM 内置适配新增保留 ID `glm`，以及路由别名 `zai-coding-cn`、`zai-coding`、`zhipu`、`bigmodel`。如果 2.0.0 的 `providers.json` 自定义 Provider 使用了这些 ID，请先改用其他 ID，否则该自定义 Provider 会因与内置 ID 冲突而被忽略。

## 自定义 Provider（零代码扩展）

把配置文件放到 `$DSH_HOME/api-usage/providers.json`；如果未设置 `DSH_HOME`，默认路径是 `~/.dsh/api-usage/providers.json`。插件每次刷新都会读取该文件。

适合接入的是 HTTP JSON API。配置只负责描述请求、取值路径和展示块，不执行脚本：

```json
{
  "version": 1,
  "providers": [
    {
      "id": "acme",
      "name": "Acme API",
      "order": 40,
      "match": {
        "providers": ["acme-official"],
        "models": ["acme-*"]
      },
      "keys": ["ACME_API_KEY"],
      "requests": {
        "account": {
          "url": "https://api.acme.example/v1/account",
          "headers": { "X-Api-Key": "{{key}}" },
          "auth": "none",
          "timeoutMs": 8000
        },
        "usage": {
          "url": "https://api.acme.example/v1/usage"
        }
      },
      "blocks": [
        {
          "id": "balance",
          "type": "balance",
          "label": "账户余额",
          "amount": "account.balance",
          "currency": "USD",
          "warnBelow": 20,
          "errorBelow": 5
        },
        {
          "id": "monthly",
          "type": "progress",
          "label": "月额度",
          "leftPercent": "usage.monthly.remainingPercent",
          "percentDigits": 1,
          "primary": "left",
          "resetsAt": "usage.monthly.resetsAt"
        },
        {
          "id": "plan",
          "type": "text",
          "label": "套餐",
          "value": "account.plan",
          "format": "text"
        }
      ],
      "pill": {
        "block": "balance",
        "type": "balance",
        "prefix": ""
      }
    }
  ]
}
```

### 配置字段

- `id`：唯一标识，小写字母 / 数字 / `-` / `_`，不能与内置 Provider 或其匹配别名冲突。
- `name`：界面显示名称。
- `order`：排序，数值越小越靠前；内置 Provider 分别为 DeepSeek 10、StepFun 20、OpenCode Go 30、GLM 40。
- `match.providers` / `match.models`：用于状态条匹配当前模型选择，支持 `*` 通配符；`providers` 为主并按 `order` 取首个匹配项，会自动包含 `id` 本身，`models` 仅在没有 provider 时作为回退。
- `keys`：凭据引用名数组；只有请求实际使用 `{{key}}` 或 `auth: "bearer"` 时才会解析 Key。
- `requests`：1–8 个请求。字段支持 `url`、`method`（默认 `GET`，可选 `POST`）、`headers`、`body`、`auth`（`bearer` 默认 / `none`）、`timeoutMs`。
- 模板只允许 `{{key}}`，可用于 URL、请求头和 JSON body；`auth: "bearer"` 时不要自定义 `Authorization` 头。
- `blocks`：最多 24 个展示块，`id` 唯一。
  - `balance`：`amount` 为必填取值路径，可选 `currency`（ISO 三字母）、`unit`、`warnBelow`、`errorBelow`。
  - `progress`：`label` 必填；可用 `usedPercent` 或 `leftPercent`，也可以用 `used` + `total` 自动计算；可选 `percentScale`、`percentDigits`（0–2）、`primary`（`used` / `left`）、`divisor`、`unit`、`resetsAt`、`expiresAt`、`status`、`limited`、`unlimited`。`status` 值为 `rate-limited` 时视为限流，`limited: true` 或 `unlimited: true` 也可直接指定。
  - `text`：`value` 为取值路径，`format` 可选 `text`（默认）、`date`、`datetime`，可选 `tone`（`ok` / `warn` / `err` / `na`）。
- `pill`：状态条摘要，可选 `block`（指定使用哪个块）、`type`（`balance` / `left-percent` / `used-percent` / `text`，不填则按块推断）、`prefix`（最多 12 个字符）。
- 取值路径示例：`usage.monthly.percent`、`items[0].used`。路径前缀匹配同名 `request` 时从该响应中取值，否则会依次尝试成功的响应。
- 时间字段支持毫秒 / 秒时间戳以及 ISO 日期字符串。

配置错误会在看板顶部显示，且不会影响其他 Provider。完整校验规则以 `src/config.js` 为准。

对于非 JSON、特殊签名或多步认证的接口，可以在 `src/providers/` 中新增一个实现 `query({ key, fetchImpl })` 的模块；现有四个内置 Provider 就是这样实现的。

## 隐私与安全

插件仅对已添加的 Provider 发送带凭据的查询请求；内置 Provider 的目标域名限于：

- `api.deepseek.com`
- `api.stepfun.com`
- `opencode.ai`
- `open.bigmodel.cn`

自定义 Provider 只会向配置文件中指定的地址发送请求。目录检测会读取 DSH 提供的 Provider 路由列表并检查凭据是否存在，但不会为未添加的 Provider 发请求；插件不记录 Key，不把 Key 或原始响应下发到客户端。`preferences.json` 只包含 Provider ID、顺序和胶囊模式，不包含 Key。

## 开发

```bash
npm run check
npm test
```

测试使用内联 fixture，不依赖真实账户数据。

## 发布

维护者发布新版本时：

1. 更新 `package.json` 中的版本号。
2. 更新 `CHANGELOG.md`。
3. 提交并推送代码。
4. 创建并推送与版本号一致的 tag，例如 `v1.0.1`。
5. GitHub Actions 会自动运行检查、测试、打包并创建 Release。

Release 资产固定命名为 `dsh-api-usage.tgz`，对应稳定地址：

```text
https://github.com/wubinstu/dsh-api-usage/releases/latest/download/dsh-api-usage.tgz
```

## 许可

MIT。项目来源与原作者信息见 [NOTICE.md](NOTICE.md)。
