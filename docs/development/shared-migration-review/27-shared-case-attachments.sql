CREATE UNIQUE INDEX IF NOT EXISTS uq_documents_owner_id ON documents(owner_id,id);

CREATE TABLE case_attachment_documents_new(
  owner_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  PRIMARY KEY(owner_id,case_id,document_id),
  FOREIGN KEY(owner_id,case_id) REFERENCES cases(owner_id,id),
  FOREIGN KEY(owner_id,document_id) REFERENCES documents(owner_id,id),
  FOREIGN KEY(owner_id,case_id,evidence_id) REFERENCES evidence(owner_id,case_id,id)
);
INSERT INTO case_attachment_documents_new(owner_id,case_id,document_id,evidence_id)
SELECT owner_id,case_id,document_id,evidence_id FROM case_attachment_documents;
DROP TABLE case_attachment_documents;
ALTER TABLE case_attachment_documents_new RENAME TO case_attachment_documents;
CREATE INDEX idx_case_attachment_document ON case_attachment_documents(document_id);
CREATE INDEX idx_case_attachment_evidence ON case_attachment_documents(owner_id,case_id,evidence_id);
