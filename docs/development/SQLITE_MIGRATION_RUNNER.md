# SQLite v21+ 迁移模块接入

依据[共享迁移方案第 5 节](shared-migration-review/README.md#5-sqlite-初始化与回滚)。A 维护共用运行器与业务初始化。C 的 v21 和 D 的 v22 已在 `server/app/schema_upgrades/` 注册，由运行器发现。

2026-12-03 起，下一版为候选确认映射及回执 v23。由 C 在 [PR #89](https://github.com/Hanxx1/RuleFlow/pull/89) 注册，声明 `requires=(21,22)`。RF-009/010 AI 调用账本移至 v24，按连续编号在 v23 后注册。归档文件名保留原实验编号，实施顺序见[现行迁移顺序](shared-migration-review/README.md#1-编号实施者和顺序)。

模块名为 `vNNN_<snake_case>.py`，从 v021 开始连续编号。文件只声明一个 `MIGRATION` 值。以下是格式示例，示例表只用于说明。

```python
from ..migration_runner import Migration

MIGRATION = Migration(
    requires=(20,),
    statements=(
        "CREATE TABLE example(id TEXT PRIMARY KEY, kind TEXT NOT NULL)",
        "CREATE INDEX idx_example_kind ON example(kind)",
    ),
    postflight=(
        ("example contains id", """
            SELECT 1 WHERE NOT EXISTS (
                SELECT 1 FROM pragma_table_info('example') WHERE name='id'
            )
        """),
    ),
)
```

- 每个 `statements` 元素是一条完整 SQL，包括多行触发器。全部使用 SQLite `execute`。事务、外键模式和台账由运行器管理。
- `requires` 列出切片具体依赖的早期版本，和执行上的连续编号分开记录。已注册的 v21 与 v22 均声明 v20。v23 直接依赖 v21/v22，AI 调用账本的 v24 按连续编号在 v23 后执行。
- `preflight` 和 `postflight` 是可选的 `(检查名, SQL)` 元组。每个查询返回零行表示通过，例如用 `SELECT … WHERE …` 返回违规行。D 将旧关系、表与入站外键匹配、重建后的旧列和引用核对放在对应检查中。
- 重建被引用表的模块设置 `rebuild=True`。运行器在空闲连接上关闭 FK，再开启写事务，校验完成后提交并恢复 FK ON。
- 版本、文件名后缀、依赖、重建模式、SQL 和检查共同参与 checksum。运行时目录定义按进程加载。发布后保留原模块，修改应放入新的迁移版本。

业务 bootstrap 提交原有 1–20 后才应用新模块。每版使用独立事务并同步登记原 `schema_migrations`，重复执行校验台账后跳过。缺号、重复编号、前向依赖、未知已应用版本或 checksum 不匹配都会停止。一次失败回滚该版本，已提交的前序版本保留。
