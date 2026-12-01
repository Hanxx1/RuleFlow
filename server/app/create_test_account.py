"""Interactive administrator command for issuing one new integration account."""
from __future__ import annotations

from contextlib import closing
import getpass
import os
from pathlib import Path
import sqlite3
import sys
from typing import TYPE_CHECKING
import warnings

from argon2.exceptions import HashingError
from pydantic import ValidationError

if TYPE_CHECKING:
    from .settings import Settings


class Refused(Exception):
    """A fixed operator-facing message with no credential or SQL details."""


def database_target(settings: Settings) -> Path:
    if settings.demo_mode:
        raise Refused("拒绝使用 Demo 模式创建联调账户。")
    target = settings.database_path
    if not isinstance(target, Path):
        raise Refused("拒绝使用内存数据库创建联调账户。")
    if not target.is_file():
        raise Refused("目标数据库文件不存在或不可访问。")
    demo = settings.demo_database_path
    if isinstance(demo, Path) and (target == demo or (demo.is_file() and target.samefile(demo))):
        raise Refused("目标指向 Demo 数据库。")
    return target


def check_database(connection: sqlite3.Connection) -> None:
    tables = {row[0] for row in connection.execute(
        "SELECT name FROM sqlite_schema WHERE type='table'"
    )}
    if not {"users", "sessions", "verification_tokens", "schema_migrations", "demo_seed_state"} <= tables:
        raise Refused("目标库缺少已初始化的 RuleFlow 鉴权结构。")
    if connection.execute(
        "SELECT count(*) FROM schema_migrations WHERE version IN (1,2)"
    ).fetchone()[0] != 2:
        raise Refused("目标库缺少基础迁移记录。")
    if connection.execute("SELECT 1 FROM demo_seed_state LIMIT 1").fetchone():
        raise Refused("目标数据库含有 Demo 初始化记录。")
    connection.execute("SELECT id,email,password_hash,verified_at,created_at,deleted_at FROM users LIMIT 0")


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args in (["-h"], ["--help"]):
        print("用法：python -m app.create_test_account")
        print("交互式创建一个新的内部联调账户，使用实例现有的 SQLite 配置。")
        return 0
    if args:
        print("此工具不接受命令行参数。请直接运行并按提示输入。", file=sys.stderr)
        return 2
    if not all(stream.isatty() for stream in (sys.stdin, sys.stdout, sys.stderr)):
        print("需要交互式终端以安全输入密码。", file=sys.stderr)
        return 2

    try:
        from . import auth
    except RuntimeError:
        print("无法加载实例数据库配置。", file=sys.stderr)
        return 2

    try:
        settings = auth.SETTINGS
        print(f"运行模式：{settings.backend_mode}，APP_ENV={os.getenv('APP_ENV', 'development')!r}")
        print(f"配置的数据库：{str(settings.database_path)!r}")
        target = database_target(settings)
        with closing(sqlite3.connect(target.as_uri() + "?mode=rw", uri=True, timeout=30)) as connection:
            connection.execute("PRAGMA foreign_keys=ON")
            check_database(connection)
            email = input("新账户邮箱：")
            with warnings.catch_warnings():
                warnings.simplefilter("error", getpass.GetPassWarning)
                password = getpass.getpass("测试密码：")
                repeated = getpass.getpass("再次输入测试密码：")
            if password != repeated:
                raise Refused("两次输入的密码不一致。")
            try:
                account = auth.Register(email=email, password=password)
            except ValidationError:
                raise Refused("邮箱无效或密码不符合现有注册要求（12–128 字符）。") from None
            print(f"将在上述数据库中新建已验证账户 {account.email.lower()!r}。")
            if input("核对目标后输入 CREATE 确认：") != "CREATE":
                raise Refused("未确认，已取消。")

            with connection:
                connection.execute("BEGIN IMMEDIATE")
                check_database(connection)
                auth.insert_user(connection, account, verified=True)
        print("已创建联调账户，可通过正常登录入口登录。")
        return 0
    except Refused as exc:
        print(str(exc), file=sys.stderr)
    except getpass.GetPassWarning:
        print("无法隐藏密码输入，已取消。", file=sys.stderr)
    except (EOFError, KeyboardInterrupt):
        print("输入中断，已取消。", file=sys.stderr)
    except sqlite3.IntegrityError:
        print("邮箱已存在或账户唯一键冲突，未创建账户。", file=sys.stderr)
    except (sqlite3.Error, OSError, HashingError):
        print("无法安全写入目标数据库，请检查实例配置、权限及数据库状态。", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
