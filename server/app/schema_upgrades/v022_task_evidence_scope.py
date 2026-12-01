"""Rebuild the three shared task tables; the common runner owns the transaction."""
from ..migration_runner import Migration

MIGRATION = Migration(
    requires=(20,),
    rebuild=True,
    preflight=(
        ('tasks legacy columns', """SELECT 1 WHERE (SELECT group_concat(name, ',') FROM (SELECT name FROM pragma_table_info('tasks') ORDER BY cid)) IS NOT 'id,owner_id,case_id,title,status,deadline,evidence_ids_json,created_at,updated_at,duration_minutes'"""),
        ('evidence legacy columns', """SELECT 1 WHERE (SELECT group_concat(name, ',') FROM (SELECT name FROM pragma_table_info('evidence') ORDER BY cid)) IS NOT 'id,owner_id,case_id,source_name,text,locator,page,created_at'"""),
        ('task_edges legacy columns', """SELECT 1 WHERE (SELECT group_concat(name, ',') FROM (SELECT name FROM pragma_table_info('task_edges') ORDER BY cid)) IS NOT 'id,owner_id,case_id,before_task_id,after_task_id'"""),
        ('tasks valid owner and case', """SELECT r.id FROM tasks r LEFT JOIN cases c ON c.id=r.case_id AND c.owner_id=r.owner_id LEFT JOIN users u ON u.id=r.owner_id WHERE c.id IS NULL OR u.id IS NULL"""),
        ('evidence valid owner and case', """SELECT r.id FROM evidence r LEFT JOIN cases c ON c.id=r.case_id AND c.owner_id=r.owner_id LEFT JOIN users u ON u.id=r.owner_id WHERE c.id IS NULL OR u.id IS NULL"""),
        ('edge endpoints', """SELECT e.id FROM task_edges e
LEFT JOIN tasks b ON b.owner_id=e.owner_id AND b.id=e.before_task_id AND b.case_id IS e.case_id
LEFT JOIN tasks a ON a.owner_id=e.owner_id AND a.id=e.after_task_id AND a.case_id IS e.case_id
WHERE b.id IS NULL OR a.id IS NULL OR b.id=a.id"""),
        ('unexpected legacy index or trigger', """SELECT name FROM sqlite_schema WHERE tbl_name IN ('tasks','evidence','task_edges') AND type IN ('index','trigger') AND sql IS NOT NULL AND name <> 'idx_tasks_owner_case_status'"""),
        ('dependent view', """SELECT name FROM sqlite_schema WHERE type='view' AND (lower(sql) LIKE '%tasks%' OR lower(sql) LIKE '%evidence%' OR lower(sql) LIKE '%task_edges%')"""),
        ('unexpected inbound reference', """SELECT s.name,f."from",f."table",f."to" FROM sqlite_schema s, pragma_foreign_key_list(s.name) f
WHERE s.type='table' AND f."table" IN ('tasks','evidence','task_edges') AND s.name NOT IN ('tasks','evidence','task_edges') EXCEPT VALUES ('task_material_links', 'task_id', 'tasks', 'id'), ('schedule_items', 'task_id', 'tasks', 'id'), ('vault_task_links', 'task_id', 'tasks', 'id'), ('import_sources', 'evidence_id', 'evidence', 'id'), ('evidence_lines', 'evidence_id', 'evidence', 'id'), ('knowledge_evidence_sources', 'evidence_id', 'evidence', 'id')"""),
        ('missing inbound reference', """VALUES ('task_material_links', 'task_id', 'tasks', 'id'), ('schedule_items', 'task_id', 'tasks', 'id'), ('vault_task_links', 'task_id', 'tasks', 'id'), ('import_sources', 'evidence_id', 'evidence', 'id'), ('evidence_lines', 'evidence_id', 'evidence', 'id'), ('knowledge_evidence_sources', 'evidence_id', 'evidence', 'id') EXCEPT SELECT s.name,f."from",f."table",f."to" FROM sqlite_schema s, pragma_foreign_key_list(s.name) f
WHERE s.type='table' AND f."table" IN ('tasks','evidence','task_edges') AND s.name NOT IN ('tasks','evidence','task_edges')"""),
    ),
    statements=(
        """CREATE UNIQUE INDEX uq_cases_owner_id ON cases(owner_id,id);""",
        """CREATE TABLE tasks_new(
  id TEXT NOT NULL PRIMARY KEY,
  owner_id TEXT NOT NULL,
  case_id TEXT,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  deadline TEXT,
  evidence_ids_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  duration_minutes INTEGER,
  origin TEXT NOT NULL DEFAULT 'legacy_unknown' CHECK(origin IN ('legacy_unknown','review_confirmed','user_input')),
  content_revision INTEGER NOT NULL DEFAULT 1 CHECK(typeof(content_revision)='integer' AND content_revision>=1),
  UNIQUE(owner_id,id),
  FOREIGN KEY(owner_id) REFERENCES users(id),
  FOREIGN KEY(owner_id,case_id) REFERENCES cases(owner_id,id),
  CHECK(case_id IS NOT NULL OR origin='user_input')
);""",
        """INSERT INTO tasks_new(id,owner_id,case_id,title,status,deadline,evidence_ids_json,created_at,updated_at,duration_minutes)
SELECT id,owner_id,case_id,title,status,deadline,evidence_ids_json,created_at,updated_at,duration_minutes FROM tasks;""",
        """CREATE TABLE evidence_new(
  id TEXT NOT NULL PRIMARY KEY,
  owner_id TEXT NOT NULL,
  case_id TEXT,
  source_name TEXT NOT NULL,
  text TEXT NOT NULL,
  locator TEXT,
  page INTEGER,
  created_at TEXT NOT NULL,
  task_id TEXT,
  source_kind TEXT NOT NULL DEFAULT 'legacy_unknown' CHECK(source_kind IN ('legacy_unknown','notice','user_input')),
  UNIQUE(owner_id,case_id,id),
  FOREIGN KEY(owner_id,case_id) REFERENCES cases(owner_id,id),
  FOREIGN KEY(owner_id,task_id) REFERENCES tasks(owner_id,id),
  CHECK((case_id IS NULL) <> (task_id IS NULL)),
  CHECK(task_id IS NULL OR source_kind='user_input')
);""",
        """INSERT INTO evidence_new(id,owner_id,case_id,source_name,text,locator,page,created_at)
SELECT id,owner_id,case_id,source_name,text,locator,page,created_at FROM evidence;""",
        """CREATE TABLE task_edges_new(
  id TEXT NOT NULL PRIMARY KEY,
  owner_id TEXT NOT NULL,
  case_id TEXT,
  before_task_id TEXT NOT NULL,
  after_task_id TEXT NOT NULL,
  FOREIGN KEY(owner_id,case_id) REFERENCES cases(owner_id,id),
  FOREIGN KEY(owner_id,before_task_id) REFERENCES tasks(owner_id,id),
  FOREIGN KEY(owner_id,after_task_id) REFERENCES tasks(owner_id,id),
  CHECK(before_task_id<>after_task_id)
);""",
        """INSERT INTO task_edges_new(id,owner_id,case_id,before_task_id,after_task_id)
SELECT id,owner_id,case_id,before_task_id,after_task_id FROM task_edges;""",
        """CREATE TEMP TABLE v022_copy_check(ok INTEGER NOT NULL CHECK(ok=1))""",
        """INSERT INTO v022_copy_check SELECT 0 WHERE EXISTS (SELECT id,owner_id,case_id,title,status,deadline,evidence_ids_json,created_at,updated_at,duration_minutes FROM tasks EXCEPT SELECT id,owner_id,case_id,title,status,deadline,evidence_ids_json,created_at,updated_at,duration_minutes FROM tasks_new) OR (SELECT count(*) FROM tasks)<>(SELECT count(*) FROM tasks_new)""",
        """INSERT INTO v022_copy_check SELECT 0 WHERE EXISTS (SELECT id,owner_id,case_id,source_name,text,locator,page,created_at FROM evidence EXCEPT SELECT id,owner_id,case_id,source_name,text,locator,page,created_at FROM evidence_new) OR (SELECT count(*) FROM evidence)<>(SELECT count(*) FROM evidence_new)""",
        """INSERT INTO v022_copy_check SELECT 0 WHERE EXISTS (SELECT id,owner_id,case_id,before_task_id,after_task_id FROM task_edges EXCEPT SELECT id,owner_id,case_id,before_task_id,after_task_id FROM task_edges_new) OR (SELECT count(*) FROM task_edges)<>(SELECT count(*) FROM task_edges_new)""",
        """DROP TABLE temp.v022_copy_check""",
        """DROP TABLE task_edges;""",
        """DROP TABLE evidence;""",
        """DROP TABLE tasks;""",
        """ALTER TABLE tasks_new RENAME TO tasks;""",
        """ALTER TABLE evidence_new RENAME TO evidence;""",
        """ALTER TABLE task_edges_new RENAME TO task_edges;""",
        """CREATE INDEX idx_tasks_owner_case_status ON tasks(owner_id,case_id,status);""",
        """CREATE INDEX idx_evidence_owner_task ON evidence(owner_id,task_id,id) WHERE task_id IS NOT NULL;""",
        """CREATE INDEX idx_task_edges_owner_scope ON task_edges(owner_id,case_id,before_task_id,after_task_id);""",
        """CREATE INDEX idx_task_edges_owner_after ON task_edges(owner_id,after_task_id,before_task_id);""",
        """CREATE UNIQUE INDEX uq_independent_task_edges
ON task_edges(owner_id,before_task_id,after_task_id) WHERE case_id IS NULL;""",
        """CREATE TRIGGER task_scope_immutable BEFORE UPDATE OF id,owner_id,case_id,origin ON tasks
WHEN NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id
  OR NEW.case_id IS NOT OLD.case_id OR NEW.origin IS NOT OLD.origin
BEGIN SELECT RAISE(ABORT,'task scope or origin immutable'); END;""",
        """CREATE TRIGGER evidence_scope_immutable BEFORE UPDATE OF id,owner_id,case_id,task_id ON evidence
WHEN NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id
  OR NEW.case_id IS NOT OLD.case_id OR NEW.task_id IS NOT OLD.task_id
BEGIN SELECT RAISE(ABORT,'evidence scope immutable'); END;""",
        """CREATE TRIGGER evidence_independent_task_insert BEFORE INSERT ON evidence
WHEN NEW.task_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tasks t WHERE t.owner_id=NEW.owner_id AND t.id=NEW.task_id AND t.case_id IS NULL
)
BEGIN SELECT RAISE(ABORT,'evidence must belong to an independent task'); END;""",
        """CREATE TRIGGER task_edge_scope_insert BEFORE INSERT ON task_edges
WHEN (SELECT count(*) FROM tasks t WHERE t.owner_id=NEW.owner_id AND t.case_id IS NEW.case_id
      AND t.id IN (NEW.before_task_id,NEW.after_task_id))<>2
BEGIN SELECT RAISE(ABORT,'task edge owner or scope mismatch'); END;""",
        """CREATE TRIGGER task_edge_scope_update BEFORE UPDATE OF owner_id,case_id,before_task_id,after_task_id ON task_edges
WHEN (SELECT count(*) FROM tasks t WHERE t.owner_id=NEW.owner_id AND t.case_id IS NEW.case_id
      AND t.id IN (NEW.before_task_id,NEW.after_task_id))<>2
BEGIN SELECT RAISE(ABORT,'task edge owner or scope mismatch'); END;""",
        """CREATE TABLE independent_task_create_receipts(
  owner_id TEXT NOT NULL REFERENCES users(id),
  operation_key TEXT NOT NULL CHECK(length(operation_key)>0),
  request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
  task_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(owner_id,operation_key),
  UNIQUE(owner_id,task_id)
);""",
        """CREATE TRIGGER independent_task_create_receipt_scope BEFORE INSERT ON independent_task_create_receipts
WHEN NOT EXISTS (
  SELECT 1 FROM tasks t
  WHERE t.owner_id=NEW.owner_id AND t.id=NEW.task_id AND t.case_id IS NULL
)
BEGIN SELECT RAISE(ABORT,'receipt must target an independent task of its owner'); END;""",
    ),
    postflight=(
        ('unexpected inbound reference', """SELECT s.name,f."from",f."table",f."to" FROM sqlite_schema s, pragma_foreign_key_list(s.name) f
WHERE s.type='table' AND f."table" IN ('tasks','evidence','task_edges') AND s.name NOT IN ('tasks','evidence','task_edges') EXCEPT VALUES ('task_material_links', 'task_id', 'tasks', 'id'), ('schedule_items', 'task_id', 'tasks', 'id'), ('vault_task_links', 'task_id', 'tasks', 'id'), ('import_sources', 'evidence_id', 'evidence', 'id'), ('evidence_lines', 'evidence_id', 'evidence', 'id'), ('knowledge_evidence_sources', 'evidence_id', 'evidence', 'id')"""),
        ('missing inbound reference', """VALUES ('task_material_links', 'task_id', 'tasks', 'id'), ('schedule_items', 'task_id', 'tasks', 'id'), ('vault_task_links', 'task_id', 'tasks', 'id'), ('import_sources', 'evidence_id', 'evidence', 'id'), ('evidence_lines', 'evidence_id', 'evidence', 'id'), ('knowledge_evidence_sources', 'evidence_id', 'evidence', 'id') EXCEPT SELECT s.name,f."from",f."table",f."to" FROM sqlite_schema s, pragma_foreign_key_list(s.name) f
WHERE s.type='table' AND f."table" IN ('tasks','evidence','task_edges') AND s.name NOT IN ('tasks','evidence','task_edges')"""),
    ),
)
