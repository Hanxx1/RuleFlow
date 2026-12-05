# CM-004 B/C 组合验证

2026-12-02，C；分支 `feat/CM-004-material-composition`，基于已推送 C 提交 `4a0693a`（其主线基线 `2efecac`）。本轮 fetch 后主线仍为 `2efecac`，B 资料分支仍为 `b770bc5`。

## 范围及重现

新增 [cm004_composition_checks.py](../../server/tests/cm004_composition_checks.py)。脚本固定读取 B 提交 `b770bc5a9b43318147972c3c2abf273b1519b9f8` 的 `server/app/services/course_materials.py` 和 `knowledge.py` Git blob，写入 pytest 临时目录，用独立模块名加载；仅把 B 资料模块的检索依赖绑定到同提交的 B 检索函数，不替换主应用模块或修改 B 源文件。没有自动 fetch、网络模型、正式迁移或私有数据访问。

这是一项显式运行的分支组合实验。文件不匹配默认 `test_*.py`，避免主线常规测试依赖尚未合入的远端 Git 对象；运行命令会收集全部组合用例，没有新增 skip/xfail。缺少指定 B 对象时直接报错，先由操作者 fetch 对应分支，不自动换成最新版本或跳过验证。

```powershell
# 仓库根；使用已安装项目依赖的 Python。
python -m pytest server/tests/cm004_composition_checks.py -q -p no:cacheprovider --basetemp=.runtime/cm004-composition --tb=short
```

复用既有隔离应用 fixture：真实知识库文本导入 API、合成登录账户、SQLite 内存库、临时原件/真实原文行及索引。B 的 initialize_repository 仅在测试库创建草案表。元数据回调只对测试中刚观察到的索引构建提供记录，不从生产旧资料推断历史，不代表已实现正式元数据台账。

## 两种组合的区别

- **现状诊断：**不覆写 B 的 verify，注入实际字节核验和 C 的索引版本回调，复现双回调丢失原因。这两项断言记录当前缺陷，不把当前结果当作产品验收标准。
- **拟议接入验证：**测试局部子类只覆写 verify，将 B 已授权关系内的 document_id/revision/hash 交给 C 的 inspect_course_material_version，其余列表、检索、关联、解绑、回执及事务代码均复用 B 原实现。完整 verifier 是实验接缝，尚未写进 B 正式服务，不能声称主应用已修复或已接真实 HTTP。

## 实际结果

首轮15项通过；新增容量、重试及回滚检查后，最终18项组合检查全部通过。与 C 核验、RF-050、知识库和 Document 六个测试文件合跑：**94 passed，5项既有弃用警告，15.15秒，退出0**。

| 检查 | 实际观察 |
| --- | --- |
| 实际资料列表及检索 | 拟议组合可读有效资料，命中携带实际 Document/line 定位；读操作数据库 dump 不变 |
| 课程范围 | 同 owner 未关联资料及另一 owner 的资料均不命中；空课程不退回全库，无命中不生成有依据答案 |
| 评分与 LIMIT 前过滤 | 同 owner 的课外资料复制5001条片段，全库检索触发容量门禁，本课程资料仍可命中；未用前端过滤替代SQL范围 |
| 资料失效 | 字节变化、缺原件、缺全部片段、片段篡改、缺元数据、Document改版、解析失败分别反馈；均不进入检索结果 |
| 多课共享 | 一资料关联春/秋两课，解绑春课不影响秋课检索，原件字节保留 |
| 越权 | 另一owner不能查本课程范围，不能关联他人Document；拒绝后数据库dump不变 |
| 重试/版本 | 同键同请求复放；stale及同键异请求拒绝，没有新增关系或回执 |
| 故障原子性 | 在写回执时注入真实SQLite触发器失败，课程关系/版本/回执一起回滚，原件不变；移除故障后同键可成功 |

OpenAPI匹配原基准 `57fdbabc46aa98c2bac5380aab0ce2b9798c4451abea73fdc9ba0d7230e99546`，Demo八份副本及路径检查通过。未跑全量后端、正式路由/迁移、前端/浏览器、真实账户部署或Android。

## 可转达 B/A 的具体结论

**B请回核：**

1. 建议 CourseMaterials 接受同连接的完整版本核验依赖，保留 C 的状态原因；不再只靠 tuple/None 拼接判断。现状真实字节变化为 `pending_verification`，拟议接入为 `document_changed`；全部索引片段丢失现状为 `index_version_unknown`，拟议为 `index_missing`。B负责正式接缝及调用范围，C提供核验并共同回归。
2. 认可复用 B 的 document_ids SQL范围过滤；空集合保持空集合，过滤先于评分/容量限制。本文没有实现第二套检索。
3. 解析失败等 `pending_verification` 的 HTTP/逐项显示策略仍待决定。建议按逐项状态展示“暂未完成核验”，保留其他有效资料，不将坏关联误标为索引历史未知。此建议需扩展 DTO 和 C 页面状态；既有[接入方案](CM004_VERIFICATION_INTEGRATION.md)的整次受控错误方案保留为备选，均未实施。

**A请协调确认：**B/C上述状态与依赖接缝、正式列表/检索/关联/解绑及回执协议、索引元数据和课程关系最终连续迁移编号/顺序、原件删除保护。随后才可接正式服务和页面装配。普通“开始推进”及本实验结果不代替公共范围批准。

本次只有测试和技术记录，没有修改 B/C 正式业务、公共 API、Schema、数据库迁移或默认测试入口，不代表 B 已接受建议。用户已授权本轮提交推送；实际SHA及推送状态以Git回执为准。前置为C核验提交`4a0693a`，建议先评审合入核验分支，再评审本轮组合增量；也可先以核验分支作为比较基线。CM-003/006/007和D任务保持原职责。原始 Codex 会话分享链接或导出待保留。
