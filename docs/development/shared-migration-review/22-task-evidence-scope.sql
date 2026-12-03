-- Run the whole file only inside the explicit FK-off rebuild transaction.
CREATE UNIQUE INDEX uq_cases_owner_id ON cases(owner_id,id);

CREATE TABLE tasks_new(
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
);
INSERT INTO tasks_new(id,owner_id,case_id,title,status,deadline,evidence_ids_json,created_at,updated_at,duration_minutes)
SELECT id,owner_id,case_id,title,status,deadline,evidence_ids_json,created_at,updated_at,duration_minutes FROM tasks;

CREATE TABLE evidence_new(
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
);
INSERT INTO evidence_new(id,owner_id,case_id,source_name,text,locator,page,created_at)
SELECT id,owner_id,case_id,source_name,text,locator,page,created_at FROM evidence;

CREATE TABLE task_edges_new(
  id TEXT NOT NULL PRIMARY KEY,
  owner_id TEXT NOT NULL,
  case_id TEXT,
  before_task_id TEXT NOT NULL,
  after_task_id TEXT NOT NULL,
  FOREIGN KEY(owner_id,case_id) REFERENCES cases(owner_id,id),
  FOREIGN KEY(owner_id,before_task_id) REFERENCES tasks(owner_id,id),
  FOREIGN KEY(owner_id,after_task_id) REFERENCES tasks(owner_id,id),
  CHECK(before_task_id<>after_task_id)
);
INSERT INTO task_edges_new(id,owner_id,case_id,before_task_id,after_task_id)
SELECT id,owner_id,case_id,before_task_id,after_task_id FROM task_edges;

DROP TABLE task_edges;
DROP TABLE evidence;
DROP TABLE tasks;
ALTER TABLE tasks_new RENAME TO tasks;
ALTER TABLE evidence_new RENAME TO evidence;
ALTER TABLE task_edges_new RENAME TO task_edges;

CREATE INDEX idx_tasks_owner_case_status ON tasks(owner_id,case_id,status);
CREATE INDEX idx_evidence_owner_task ON evidence(owner_id,task_id,id) WHERE task_id IS NOT NULL;
CREATE INDEX idx_task_edges_owner_scope ON task_edges(owner_id,case_id,before_task_id,after_task_id);
CREATE INDEX idx_task_edges_owner_after ON task_edges(owner_id,after_task_id,before_task_id);
CREATE UNIQUE INDEX uq_independent_task_edges
ON task_edges(owner_id,before_task_id,after_task_id) WHERE case_id IS NULL;

CREATE TRIGGER task_scope_immutable BEFORE UPDATE OF id,owner_id,case_id,origin ON tasks
WHEN NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id
  OR NEW.case_id IS NOT OLD.case_id OR NEW.origin IS NOT OLD.origin
BEGIN SELECT RAISE(ABORT,'task scope or origin immutable'); END;

CREATE TRIGGER evidence_scope_immutable BEFORE UPDATE OF id,owner_id,case_id,task_id ON evidence
WHEN NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id
  OR NEW.case_id IS NOT OLD.case_id OR NEW.task_id IS NOT OLD.task_id
BEGIN SELECT RAISE(ABORT,'evidence scope immutable'); END;

CREATE TRIGGER evidence_independent_task_insert BEFORE INSERT ON evidence
WHEN NEW.task_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM tasks t WHERE t.owner_id=NEW.owner_id AND t.id=NEW.task_id AND t.case_id IS NULL
)
BEGIN SELECT RAISE(ABORT,'evidence must belong to an independent task'); END;

CREATE TRIGGER task_edge_scope_insert BEFORE INSERT ON task_edges
WHEN (SELECT count(*) FROM tasks t WHERE t.owner_id=NEW.owner_id AND t.case_id IS NEW.case_id
      AND t.id IN (NEW.before_task_id,NEW.after_task_id))<>2
BEGIN SELECT RAISE(ABORT,'task edge owner or scope mismatch'); END;

CREATE TRIGGER task_edge_scope_update BEFORE UPDATE OF owner_id,case_id,before_task_id,after_task_id ON task_edges
WHEN (SELECT count(*) FROM tasks t WHERE t.owner_id=NEW.owner_id AND t.case_id IS NEW.case_id
      AND t.id IN (NEW.before_task_id,NEW.after_task_id))<>2
BEGIN SELECT RAISE(ABORT,'task edge owner or scope mismatch'); END;

CREATE TABLE independent_task_create_receipts(
  owner_id TEXT NOT NULL REFERENCES users(id),
  operation_key TEXT NOT NULL CHECK(length(operation_key)>0),
  request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
  task_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(owner_id,operation_key),
  UNIQUE(owner_id,task_id)
);

-- Verify the target at insert time so a later Task delete can retain the receipt.
CREATE TRIGGER independent_task_create_receipt_scope BEFORE INSERT ON independent_task_create_receipts
WHEN NOT EXISTS (
  SELECT 1 FROM tasks t
  WHERE t.owner_id=NEW.owner_id AND t.id=NEW.task_id AND t.case_id IS NULL
)
BEGIN SELECT RAISE(ABORT,'receipt must target an independent task of its owner'); END;
