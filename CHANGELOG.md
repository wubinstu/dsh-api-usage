# Changelog

## 1.0.0

- 项目更名为 `dsh-api-usage`，重新初始化 Git 历史与版本号。
- 内置 Provider：DeepSeek、阶跃星辰（余额 + Step Plan）、OpenCode Go。
- OpenCode Go 查询 5 小时 / 7 天 / 1 个月三组额度，状态条显示月额度剩余百分比。
- 新增零代码自定义 Provider 配置：`$DSH_HOME/api-usage/providers.json`，支持多个 HTTP JSON 请求、凭据引用、模板、余额 / 进度 / 文字块与状态条摘要。
- 状态条只显示当前模型对应 Provider 的摘要，降低 pill 长度；点击展开完整看板。
- 看板统一展示全部 Provider：进度条、已用 / 剩余百分比、额度明细、重置与到期时间倒计时、限流状态和配置错误提示。
- DeepSeek 支持北京时间高峰 / 低谷规则、周末与法定节假日判断、下一时段倒计时和边界自动刷新；未收录年份显示“时段未知”。
- Step Plan 支持剩余百分比状态色，未知数据不会显示为不限量；余额与套餐部分失败互不影响。
- 每 60 秒自动刷新，支持手动刷新、请求取消和过期响应保护。
- 更新 GitHub Release 自动打包工作流，输出固定文件名 `dsh-api-usage.tgz`。
