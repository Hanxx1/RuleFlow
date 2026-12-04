CREATE TABLE notice_candidate_confirmations(
  owner_id TEXT NOT NULL,
  operation_key TEXT NOT NULL CHECK(length(operation_key)>0),
  set_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL,
  decision_revision INTEGER NOT NULL CHECK(typeof(decision_revision)='integer' AND decision_revision>0),
  action TEXT NOT NULL CHECK(action IN ('create_case','link_case','ignore')),
  case_id TEXT,
  request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
  response_json TEXT NOT NULL CHECK(json_valid(response_json) AND json_type(response_json)='object'),
  confirmed_at TEXT NOT NULL,
  PRIMARY KEY(owner_id,operation_key),
  UNIQUE(owner_id,set_id,candidate_id),
  UNIQUE(owner_id,set_id,candidate_id,case_id),
  FOREIGN KEY(owner_id,set_id,candidate_id) REFERENCES notice_candidates(owner_id,set_id,id),
  FOREIGN KEY(owner_id,case_id) REFERENCES cases(owner_id,id),
  CHECK((action='ignore') = (case_id IS NULL))
);

CREATE TABLE notice_candidate_case_links(
  owner_id TEXT NOT NULL,
  set_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  PRIMARY KEY(owner_id,set_id,candidate_id),
  UNIQUE(owner_id,set_id,candidate_id,case_id),
  FOREIGN KEY(owner_id,set_id,candidate_id,case_id)
    REFERENCES notice_candidate_confirmations(owner_id,set_id,candidate_id,case_id)
);
CREATE INDEX idx_notice_candidate_case ON notice_candidate_case_links(owner_id,case_id);

CREATE TABLE notice_candidate_evidence_links(
  owner_id TEXT NOT NULL,
  set_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  PRIMARY KEY(owner_id,set_id,candidate_id,source_ref),
  FOREIGN KEY(owner_id,set_id,candidate_id,case_id)
    REFERENCES notice_candidate_case_links(owner_id,set_id,candidate_id,case_id),
  FOREIGN KEY(owner_id,case_id,evidence_id) REFERENCES evidence(owner_id,case_id,id)
);
CREATE INDEX idx_notice_evidence_case ON notice_candidate_evidence_links(owner_id,case_id,evidence_id);

CREATE TRIGGER notice_confirmation_decision_insert BEFORE INSERT ON notice_candidate_confirmations
WHEN NOT EXISTS (
  SELECT 1 FROM notice_candidates c WHERE c.owner_id=NEW.owner_id AND c.set_id=NEW.set_id
   AND c.id=NEW.candidate_id AND c.decision_revision=NEW.decision_revision
)
BEGIN SELECT RAISE(ABORT,'candidate decision revision mismatch'); END;

-- The writer also revalidates text/byte digests and current snapshot in its transaction.
CREATE TRIGGER notice_evidence_link_source_insert BEFORE INSERT ON notice_candidate_evidence_links
WHEN NOT EXISTS (
  SELECT 1 FROM notice_candidate_sets n,json_each(n.source_snapshot_json,'$.refs') ref
  WHERE n.owner_id=NEW.owner_id AND n.id=NEW.set_id AND ref.key=NEW.source_ref
    AND ((json_extract(ref.value,'$.kind')='source_text'
          AND NOT EXISTS (SELECT 1 FROM evidence_lines el WHERE el.evidence_id=NEW.evidence_id))
      OR (json_extract(ref.value,'$.kind')='document_line' AND EXISTS (
        SELECT 1 FROM evidence_lines el JOIN document_lines dl ON dl.id=el.line_id
        WHERE el.owner_id=NEW.owner_id AND el.evidence_id=NEW.evidence_id
          AND el.document_id=json_extract(ref.value,'$.document_id')
          AND el.line_id=json_extract(ref.value,'$.line_id')
          AND dl.owner_id=NEW.owner_id AND dl.document_id=el.document_id)))
)
BEGIN SELECT RAISE(ABORT,'candidate source and evidence line mismatch'); END;

CREATE TRIGGER notice_evidence_link_immutable BEFORE UPDATE ON notice_candidate_evidence_links
BEGIN SELECT RAISE(ABORT,'candidate evidence mapping immutable'); END;
CREATE TRIGGER notice_case_link_immutable BEFORE UPDATE ON notice_candidate_case_links
BEGIN SELECT RAISE(ABORT,'candidate case mapping immutable'); END;
CREATE TRIGGER notice_confirmation_immutable BEFORE UPDATE ON notice_candidate_confirmations
BEGIN SELECT RAISE(ABORT,'confirmation receipt immutable'); END;
CREATE TRIGGER notice_confirmed_candidate_immutable BEFORE UPDATE ON notice_candidates
WHEN EXISTS (SELECT 1 FROM notice_candidate_confirmations r
             WHERE r.owner_id=OLD.owner_id AND r.set_id=OLD.set_id AND r.candidate_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'final candidate immutable'); END;
