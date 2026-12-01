CREATE UNIQUE INDEX IF NOT EXISTS uq_documents_owner_id ON documents(owner_id,id);
CREATE TABLE cm_course_scopes(
  owner_id TEXT NOT NULL REFERENCES users(id),
  course_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>=0),
  active INTEGER NOT NULL CHECK(active IN (0,1)),
  PRIMARY KEY(owner_id,course_id)
);
CREATE TABLE cm_material_links(
  owner_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  document_revision INTEGER NOT NULL CHECK(typeof(document_revision)='integer' AND document_revision>=1),
  document_sha256 TEXT NOT NULL CHECK(length(document_sha256)=64 AND document_sha256 NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY(owner_id,course_id,document_id),
  FOREIGN KEY(owner_id,course_id) REFERENCES cm_course_scopes(owner_id,course_id),
  FOREIGN KEY(owner_id,document_id) REFERENCES documents(owner_id,id)
);
CREATE INDEX idx_cm_material_document ON cm_material_links(owner_id,document_id);
CREATE TABLE cm_material_receipts(
  owner_id TEXT NOT NULL REFERENCES users(id),
  operation_key TEXT NOT NULL,
  request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  result_json TEXT NOT NULL CHECK(json_valid(result_json) AND json_type(result_json)='object'),
  PRIMARY KEY(owner_id,operation_key)
);
