CREATE UNIQUE INDEX uq_knowledge_documents_owner_id ON knowledge_documents(owner_id,id);
CREATE TABLE knowledge_index_metadata(
  owner_id TEXT NOT NULL,
  knowledge_id TEXT NOT NULL,
  document_revision INTEGER NOT NULL CHECK(typeof(document_revision)='integer' AND document_revision>=1),
  document_sha256 TEXT NOT NULL CHECK(length(document_sha256)=64 AND document_sha256 NOT GLOB '*[^0-9a-f]*'),
  algorithm_version TEXT NOT NULL CHECK(length(algorithm_version)>0),
  indexed_at TEXT NOT NULL,
  PRIMARY KEY(owner_id,knowledge_id),
  FOREIGN KEY(owner_id,knowledge_id) REFERENCES knowledge_documents(owner_id,id) ON DELETE CASCADE
);
