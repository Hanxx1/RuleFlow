# 有绪 CampusWeave｜RF-019 补充通知差异核对内部切片

2026-12-02，C；分支 `feat/RF-019-notice-diff`，基线 main `2efecac`。任务卡允许先实现差异纯函数；本轮只实现观察结果的比较，不将其作为正式确认、更新有效要求或跨模块失效协议。

## 实际入口

新增 `server/app/services/notice_analysis_diff.py`：

- `snapshot_notice_analysis`：可信调用方提供已授权的同一真实Case、历史revision、完整AIAnalysis形状的analysis、既有日期提取结果、相应历史Evidence文本及明确需要保留的人工值。函数复制并冻结内部JSON快照，不查询数据库／文件／网络。
- `compare_notice_analyses(before, after)`：要求同owner／Case及严格递增revision；输出冻结的 `NoticeAnalysisDiff`，`data()`每次返回独立副本。结果包括四类变化、双方原始项／引文、待核对原因、双方人工值及 `applied:false`、`eligibility:UNKNOWN`。不执行画像资格计算。

以上是模块内部输入和结果，不是已批准的HTTP DTO、持久存储格式或正式EvidenceRef转换器。owner／Case字段相等只能防止传错上下文，不能证明客户端有权访问；未来可信宿主必须先从认证会话和owner范围查询取得两版数据。

## 比较行为

| 范围 | 匹配提示键 | 可观察变化 |
|---|---|---|
| 条件 | 原规则label；未支持条件原value | AST、kind、未支持／推断标记；不以相同画像字段推断同一条件 |
| 材料 | 原title | 现有state及内容，不把旧missing状态解释成“必交”或当前缺件事实 |
| 步骤 | 原title | deadline、duration_minutes、origin等既有字段，不改Task／日程 |
| 日期 | role | raw、value、precision、inferred；一个角色多日期无法可靠配对时待人工核对 |

这些键仅为并排核对提示，不是稳定业务ID。仅比较明确支持的四类结构；不比较标题／摘要、audience／submission、外部链接及全局questions等，空changes不表示整份通知语义相同。

先按内容、引用和待核对原因进行多重集合精确匹配；数组重排、Evidence列表顺序、日期重生成ID／偏移、and/or子节点重排不制造内容变化。不会合并重复计数或修改原AST。

唯一提示键下分为added、removed、content_changed、evidence_changed、review_state_changed；changed_fields列出变化的顶层内容字段。重命名列为新增／移除观察，不模糊匹配；重复标题／条件或同角色多日期的剩余项统一ambiguous，不按位置配对，即使恰好只剩一对也不擅自推断身份。removed仅表示新分析没有该观察，不意味着补充通知明确撤销旧要求。

双方保留原始内容和原句，引用信息含ref、quote、source状态及提供文本的SHA-256；不输出整份来源正文。仅短引在提供文本中逐字存在才标available，它只表示文字定位，不代表语义正确或永久可用。来源缺失、无短引、短引不符、重复引用及未支持条件保留待核对原因，不自动补写引文。相同内容但来源ID／短引／源文本摘要变化单列依据变化。AST 每个节点保留与其绑定的依据，分支间互换依据列为 evidence_changed；and/or 子节点纯重排仍不产生误报。

日期同时复用既有 `extract_dates` 在完整的已提供来源文本中提取，再按短引定位唯一对应日期并核对raw／value／precision／role／inferred；候选日期与完整来源提取结果不符或短引无法可靠定位唯一日期时标DATE_EXTRACTION_MISMATCH，不让截短短引遗漏截止时刻或时区。缺年份、时区待核对、多个截止等原原因保留，value为空不推断年份或转FALSE。即使字符串是合法ISO日期，也不能据此认定它由通知支持。

## 人工值和缺失历史

人工修正通过内部 `manual_overrides` 显式传入，每项含section、key、value、reason；本模块不自动读本机或数据库的人工修改。结果分别保留before／after人工值；相关变化标MANUAL_VALUE_PRESERVED，仅人工值变化时也要求核对，不生成通知内容变化。未设计自动覆盖优先级，也不会把人工值写成原文证据。

完整输入须显式提供rules、materials、tasks、unsupported_conditions四个数组和dates，拒绝缺失数组，不默认补空制造“全部删除”。历史缺少某类数据时，宿主必须先说明不可比较，不得为绕过校验填假空数组。旧Evidence全文若不可恢复，应明确缺失，不用当前改版文本冒充历史原文。提供历史文本和快照真实性由宿主负责；摘要不是来源真实性或授权证明。

输入整体限制2MB、JSON深度40／节点30000；日期最多200，Evidence最多1000，人工值最多200，并复用现有AIAnalysis数量限制和AST白名单校验。错误只给固定内部code，不回显原始敏感输入。未知材料状态或未来扩展字段须另行适配，不能偷偷丢字段。

## 验证和使用

按仓库README准备Python环境，从根目录运行：

```powershell
python -X utf8 -m pytest server/tests/test_notice_analysis_diff.py -q -p no:cacheprovider
```

测试使用合成通知和隔离SQLite／账户，包含已有真实上传、Review读取和确认入口，比较前后数据库dump一致；实际已确认的人工截止和done任务保持不变。它们不代表RF-016、多候选确认或真实校园通知语义评测通过。准确命令／结果见 [C工作记录](records/C_notice_case.md)。本轮无UI改动，无需启动新页面。

后续正式接入仍需确认历史快照来源及版本协议、差异采纳与人工修正优先规则、关联Case的Review保全、RF-020材料版本、B资料／草稿失效及D排程版本接口。只有经用户确认的变化才能更新有效要求；跨模块失效联调和HTTP／页面另行评审。本轮未改main、Review、Provider、数据库迁移、共享Schema、B/D模块或Android，无新依赖；RF-019整卡未完成。
