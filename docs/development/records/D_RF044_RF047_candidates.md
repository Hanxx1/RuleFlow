# RF-044 / RF-047 排程候选联调

基线为 main 的 73755e0。联调包内补丁可在此基线的干净工作树执行 `git apply --check RF-044-RF-047.patch` 及 `git apply RF-044-RF-047.patch`。沿用现有账户服务和移动端启动方式，无新增依赖或迁移。

## 移动入口

登录后进入「执行计划 → 日程安排」。勾选待办/进行中的任务；跨事项时在「添加其他事项的任务」选择并载入。设置本次工作时段、偏好开始小时，生成方案；切换方案查看具体片段，取消可放弃本次预览。确认仅提交选中的草案。

## HTTP

用已登录账户 Bearer token 调用 `POST /api/v1/schedule/candidates`。最小请求为 `{"task_ids":["实际任务ID"],"preferred_hour":9}`。跨事项传多个实际 ID 并省略 case_id。支持旧预览的 window_start、window_end、timezone、preferences 和经同意的课表字段。显式起点须在未来。任务须属于当前账户及已核对事项。

读取 data.candidates、data.unscheduled 和 data.attempts。候选各自含 draft_id、suggestions、unscheduled、metrics。候选内的 unscheduled 解释部分可行；没有候选时看顶层 unscheduled。任务条目包含 evidence_ids。最多选 32 项，最多 7 次确定性求解、返回 3 个去重候选。比较先取最高任务覆盖数，再按成本升序。成本为从窗口起点到最后完成的小时数，加新增片段单日峰值分钟数除以 30，再加片段开始时间平均偏离偏好时刻的分钟数除以 30。取整规则见求解器。分数相同仍可有不同布局。搜索结果数量不代表数学上的解总数。

选择后向 `POST /api/v1/schedule/drafts/{draft_id}/commit` 发送 `{"consent":true}`；如生成时带 calendar_revision，须带回相同版本。占用或任务变化后重新生成。生成和比较只创建候选草案，正式日程仅在确认时写入。

## 复验

在配置好服务端依赖的 server 目录运行 `python -m pytest -q -s tests/test_schedule_candidates_http.py`。测试自行启动临时端口的 Uvicorn，用真实 HTTP 注册隔离测试账户、导入和确认两条事项、设置任务耗时并请求候选。两个 30 分钟任务来自不同事项。单选/跨事项多选在 180 分钟窗口均得到 3 个方案；单选 30 分钟窗口得到唯一方案，15 分钟窗口无方案。还检查部分可行、空选、越权、重复生成、确认前无正式日程、非首选提交、幂等及兄弟草案失效。

移动端在 mobile 运行 `npm ci`、`npm test`、`npm run build`。组件测试覆盖选择、比较与确认，真机显示和团队独立验收待联调。草案版本编辑、片段固定与局部重算另属 RF-045/046。
