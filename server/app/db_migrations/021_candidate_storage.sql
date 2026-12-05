CREATE UNIQUE INDEX uq_import_batches_owner_id ON import_batches(owner_id,id);

CREATE TABLE notice_candidate_sets(
  id TEXT NOT NULL PRIMARY KEY,
  owner_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  analysis_version INTEGER NOT NULL CHECK(typeof(analysis_version)='integer' AND analysis_version>=1),
  batch_revision INTEGER NOT NULL CHECK(typeof(batch_revision)='integer' AND batch_revision>=0),
  source_snapshot_json TEXT NOT NULL CHECK(json_valid(source_snapshot_json)
    AND json_type(source_snapshot_json)='object'
    AND json_type(source_snapshot_json,'$.refs') IS 'object'
    AND json_type(source_snapshot_json,'$.sources') IS 'array'),
  snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL,
  UNIQUE(owner_id,id),
  UNIQUE(owner_id,batch_id,analysis_version),
  FOREIGN KEY(owner_id,batch_id) REFERENCES import_batches(owner_id,id)
);

CREATE TABLE notice_candidates(
  id TEXT NOT NULL PRIMARY KEY,
  owner_id TEXT NOT NULL,
  set_id TEXT NOT NULL,
  candidate_key TEXT NOT NULL CHECK(length(candidate_key)>0),
  candidate_json TEXT NOT NULL CHECK(json_valid(candidate_json) AND json_type(candidate_json)='object'),
  decision_revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(decision_revision)='integer' AND decision_revision>=0),
  decision_json TEXT CHECK(decision_json IS NULL OR (json_valid(decision_json) AND json_type(decision_json)='object')),
  UNIQUE(owner_id,set_id,id),
  UNIQUE(owner_id,set_id,candidate_key),
  FOREIGN KEY(owner_id,set_id) REFERENCES notice_candidate_sets(owner_id,id),
  CHECK((decision_revision=0 AND decision_json IS NULL) OR (decision_revision>0 AND decision_json IS NOT NULL))
);

CREATE TRIGGER notice_set_immutable BEFORE UPDATE ON notice_candidate_sets
BEGIN SELECT RAISE(ABORT,'candidate set immutable'); END;
CREATE TRIGGER notice_candidate_snapshot_immutable
BEFORE UPDATE OF id,owner_id,set_id,candidate_key,candidate_json ON notice_candidates
BEGIN SELECT RAISE(ABORT,'candidate snapshot immutable'); END;
CREATE TRIGGER notice_candidate_decision_revision
BEFORE UPDATE OF decision_revision,decision_json ON notice_candidates
WHEN NEW.decision_revision<>OLD.decision_revision+1
BEGIN SELECT RAISE(ABORT,'candidate decision revision must increment'); END;
