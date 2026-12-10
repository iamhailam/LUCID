-- Source evidence is independent of presentation data. Legacy products remain unverified.
CREATE TABLE catalog_sources (
  source_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  website_url TEXT NOT NULL UNIQUE CHECK (website_url ~ '^https://'),
  terms_url TEXT NOT NULL CHECK (terms_url ~ '^https://'),
  rights_status VARCHAR(20) NOT NULL DEFAULT 'NEEDS_REVIEW' CHECK (rights_status IN ('VERIFIED','NEEDS_REVIEW','REJECTED')),
  rights_evidence TEXT,
  checked_at TIMESTAMPTZ,
  CHECK (rights_status <> 'VERIFIED' OR (NULLIF(TRIM(rights_evidence),'') IS NOT NULL AND checked_at IS NOT NULL))
);
CREATE TABLE product_provenance (
  product_id BIGINT PRIMARY KEY REFERENCES products(product_id) ON DELETE CASCADE,
  source_id BIGINT NOT NULL REFERENCES catalog_sources(source_id) ON DELETE RESTRICT,
  source_product_id TEXT NOT NULL CHECK (LENGTH(TRIM(source_product_id)) > 0),
  source_product_url TEXT NOT NULL UNIQUE CHECK (source_product_url ~ '^https://'),
  model TEXT,
  collected_at TIMESTAMPTZ NOT NULL,
  reference_price NUMERIC(15,2) CHECK (reference_price >= 0),
  reference_currency VARCHAR(3) CHECK (reference_currency ~ '^[A-Z]{3}$'),
  verification_status VARCHAR(20) NOT NULL DEFAULT 'NEEDS_REVIEW' CHECK (verification_status IN ('VERIFIED','NEEDS_REVIEW','REJECTED')),
  verification_evidence TEXT,
  UNIQUE (source_id, source_product_id),
  CHECK (verification_status <> 'VERIFIED' OR NULLIF(TRIM(verification_evidence),'') IS NOT NULL)
);
CREATE TABLE image_provenance (
  image_id BIGINT PRIMARY KEY REFERENCES product_images(image_id) ON DELETE CASCADE,
  original_image_url TEXT NOT NULL CHECK (original_image_url ~ '^https://'),
  source_product_url TEXT NOT NULL CHECK (source_product_url ~ '^https://'),
  r2_object_key TEXT NOT NULL UNIQUE CHECK (r2_object_key ~ '^products/[a-f0-9-]{36}\.(jpg|png|webp)$'),
  sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  perceptual_hash VARCHAR(64),
  mime_type VARCHAR(20) NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  width INTEGER NOT NULL CHECK (width > 0 AND width <= 8192),
  height INTEGER NOT NULL CHECK (height > 0 AND height <= 8192),
  verification_status VARCHAR(20) NOT NULL DEFAULT 'NEEDS_REVIEW' CHECK (verification_status IN ('VERIFIED','NEEDS_REVIEW','REJECTED')),
  rights_status VARCHAR(20) NOT NULL DEFAULT 'NEEDS_REVIEW' CHECK (rights_status IN ('VERIFIED','NEEDS_REVIEW','REJECTED')),
  verification_evidence TEXT,
  rights_evidence TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL,
  CHECK (width::bigint * height <= 16000000),
  CHECK (verification_status <> 'VERIFIED' OR NULLIF(TRIM(verification_evidence),'') IS NOT NULL),
  CHECK (rights_status <> 'VERIFIED' OR NULLIF(TRIM(rights_evidence),'') IS NOT NULL)
);
CREATE INDEX idx_image_provenance_sha256 ON image_provenance(sha256);
-- Retriable delete intent commits atomically with removal of the gallery reference.
CREATE TABLE storage_cleanup_jobs (
  cleanup_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  image_url TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_attempt_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);
CREATE INDEX idx_storage_cleanup_pending ON storage_cleanup_jobs(cleanup_id) WHERE completed_at IS NULL;
