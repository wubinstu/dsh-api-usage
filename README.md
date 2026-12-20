# dsh-api-usage

一个可扩展的 DSH Web GUI 用量看板：在输入框下方显示当前模型对应的 API 余额 / 订阅用量，点击展开全部 Provider 的详细额度与重置时间。

内置 **DeepSeek**、**StepFun** 和 **OpenCode Go**，同时支持通过 JSON 配置新增自定义 Provider。

## 功能

- 状态条（pill）自动跟随当前模型 / provider，只显示当前 Provider 的关键摘要：
  - DeepSeek：账户余额 + 高峰 / 低谷时段。
  - StepFun：账户余额 + Step Plan 用量摘要。
  - OpenCode Go：月额度剩余百分比，例如 `月剩 46%`。
  - 无法匹配当前模型时显示通用 `API 用量` 入口。
- 点击状态条展开看板，面板通过 document portal 渲染，不影响输入框布局。
- 看板列出全部 Provider：
  - 每家仅显示 Provider 名称作为标题，摘要只保留在状态条中。
  - 余额行、套餐 / 账户文字信息。
  - 订阅窗口进度条，显示已用 / 剩余百分比，并按 Provider 补充额度明细、重置时间与倒计时；所有明细统一为左侧标题、右侧内容的右对齐两列布局。
  - 限流状态单独提示。
- DeepSeek：官方账户余额，支持 CNY / USD 多币种确定性选择；按北京时间显示高峰 / 低谷与下一时段倒计时。
- StepFun：官方账户余额 + Step Plan 套餐 / 加油包用量；额度标题行直接显示 `用 x 剩 y%`，明细先显示当前峰谷时段与下一时段倒计时，再显示重置 / 到期时间；余额与套餐部分失败互不影响。
- OpenCode Go：查询 `5 小时`、`7 天`、`1 个月` 三组额度与重置时间；重置时间显示为月/日 时:分，不显示年份。
- 每 60 秒自动刷新，也可手动刷新；请求可取消，过期响应不会覆盖新状态。
- 加载、未找到 Key、查询失败、暂不可用等状态明确区分，不把未知数据显示为 `0`。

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
- `order`：排序，数值越小越靠前；内置 Provider 分别为 DeepSeek 10、StepFun 20、OpenCode Go 30。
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

对于非 JSON、特殊签名或多步认证的接口，可以在 `src/providers/` 中新增一个实现 `query({ key, fetchImpl })` 的模块；现有三个内置 Provider 就是这样实现的。

## 隐私与安全

插件只向以下内置官方域名发送带凭据的查询请求：

- `api.deepseek.com`
- `api.stepfun.com`
- `opencode.ai`

自定义 Provider 只会向配置文件中指定的地址发送请求。插件不记录 Key，不把原始响应下发到客户端，也不读取无关提供商或中转站配置。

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
