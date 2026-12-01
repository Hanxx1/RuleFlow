# SQLite v21+ 迁移模块接入

依据[共享迁移方案第 5 节](shared-migration-review/README.md#5-sqlite-初始化与回滚)。A 维护共用运行器与业务初始化。C 在 `server/app/schema_upgrades/v021_candidate_storage.py` 实施 v21，D 在同一目录的 `v022_task_evidence_scope.py` 实施 v22。模块由运行器发现，两个 PR 各自添加模块及测试。最终编号由 A 在合入前核对。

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
- `requires` 列出切片具体依赖的早期版本，和执行上的连续编号分开记录。C 的 v21 可依赖 v20；D 的 v22 若沿用当前设计，可同样只声明 v20，编号核定时允许互换。
- `preflight` 和 `postflight` 是可选的 `(检查名, SQL)` 元组。每个查询返回零行表示通过，例如用 `SELECT … WHERE …` 返回违规行。D 将旧关系、表与入站外键匹配、重建后的旧列和引用核对放在对应检查中。
- 重建被引用表的模块设置 `rebuild=True`。运行器在空闲连接上关闭 FK，再开启写事务，校验完成后提交并恢复 FK ON。
- 版本、文件名后缀、依赖、重建模式、SQL 和检查共同参与 checksum。运行时目录定义按进程加载。发布后保留原模块，修改应放入新的迁移版本。

业务 bootstrap 提交原有 1–20 后才应用新模块。每版使用独立事务并同步登记原 `schema_migrations`，重复执行校验台账后跳过。缺号、重复编号、前向依赖、未知已应用版本或 checksum 不匹配都会停止。一次失败回滚该版本，已提交的前序版本保留。
