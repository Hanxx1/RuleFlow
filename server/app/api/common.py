"""Shared HTTP serialization and owner lookup; no router imports."""
from datetime import date, datetime, timezone
from fastapi import HTTPException
from ..auth import conn, envelope
from ..bootstrap import database
from ..services.schedule import parse_instant, utc_iso

def normalize_deadline(value):
 if not value:return None
 try:return date.fromisoformat(value).isoformat() if len(value)==10 else utc_iso(parse_instant(value))
 except (ValueError, OverflowError):raise HTTPException(422,'deadline 必须为有效ISO日期或带时区时间')

def stamp():return datetime.now(timezone.utc).isoformat()

def data(x,meta=None):return envelope(x,meta)

def owned(table,oid,uid):
 with conn() as c:r=c.execute(f'SELECT * FROM {table} WHERE id=? AND owner_id=?',(oid,uid)).fetchone()
 if not r:raise HTTPException(404,'资源不存在')
 return r

def schedule_item_json(row):
    item = dict(row)
    owner = item.pop('owner_id')
    with conn() as c:
        flags = c.execute("""
            SELECT (SELECT locked FROM schedule_locks WHERE item_id=:id AND owner_id=:owner) AS locked,
                   EXISTS(SELECT 1 FROM schedule_item_completions
                          WHERE item_id=:id AND owner_id=:owner) AS completed
        """, {'id': item['id'], 'owner': owner}).fetchone()
    item.update(locked=bool(flags['locked']), completed=bool(flags['completed']))
    return item
