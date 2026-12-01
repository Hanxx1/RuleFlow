CREATE TABLE ai_operations(
  owner_id TEXT NOT NULL REFERENCES users(id),
  operation_key TEXT NOT NULL CHECK(length(operation_key)>0),
  purpose TEXT NOT NULL CHECK(length(purpose)>0),
  input_sha256 TEXT NOT NULL CHECK(length(input_sha256)=64 AND input_sha256 NOT GLOB '*[^0-9a-f]*'),
  state TEXT NOT NULL CHECK(state IN ('running','succeeded','failed','uncertain')),
  execution_token TEXT NOT NULL CHECK(length(execution_token)>0),
  success_receipt_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(owner_id,operation_key),
  CHECK((state='succeeded' AND success_receipt_json IS NOT NULL AND json_valid(success_receipt_json)
         AND json_type(success_receipt_json)='object')
     OR (state<>'succeeded' AND success_receipt_json IS NULL))
);

CREATE TABLE ai_attempts(
  owner_id TEXT NOT NULL,
  operation_key TEXT NOT NULL,
  attempt_no INTEGER NOT NULL CHECK(typeof(attempt_no)='integer' AND attempt_no>=1),
  request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
  provider_model TEXT NOT NULL,
  budget_bucket TEXT NOT NULL CHECK(length(budget_bucket)>0),
  reserved_units INTEGER NOT NULL CHECK(typeof(reserved_units)='integer' AND reserved_units>=0),
  charged_units INTEGER CHECK(charged_units IS NULL OR (typeof(charged_units)='integer' AND charged_units>=0)),
  state TEXT NOT NULL CHECK(state IN ('reserved','in_flight','settled','released','unknown')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(owner_id,operation_key,attempt_no),
  FOREIGN KEY(owner_id,operation_key) REFERENCES ai_operations(owner_id,operation_key),
  CHECK((state='settled' AND charged_units IS NOT NULL) OR (state<>'settled' AND charged_units IS NULL))
);
CREATE UNIQUE INDEX uq_ai_attempt_open ON ai_attempts(owner_id,operation_key)
WHERE state IN ('reserved','in_flight','unknown');
CREATE INDEX idx_ai_attempt_budget ON ai_attempts(budget_bucket,state,owner_id);
