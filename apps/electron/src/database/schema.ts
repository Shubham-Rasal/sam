// Database schema definitions for the VLM auto-tagging system

export const SCHEMA_VERSION = 8;

export const CREATE_TABLES_SQL = `
-- Workspaces table: stores workspace/namespace information
CREATE TABLE IF NOT EXISTS workspaces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  folder_path TEXT UNIQUE NOT NULL,
  context_prompt TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
  asset_count INTEGER DEFAULT 0
);

-- Assets table: stores metadata about each media file
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER,
  path TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('image', 'video', 'audio', 'document')),
  file_size INTEGER,
  file_hash TEXT,
  display_name TEXT,
  duration REAL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME,
  processing_status TEXT DEFAULT 'pending' CHECK (processing_status IN ('pending', 'processing', 'completed', 'failed')),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  UNIQUE(workspace_id, path)
);

-- Tags table: stores AI-generated and manual tags for assets
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id INTEGER NOT NULL,
  tag TEXT NOT NULL,
  confidence REAL DEFAULT 1.0,
  source TEXT NOT NULL CHECK (source IN ('vlm', 'manual', 'whisper')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
  UNIQUE(asset_id, tag, source)
);

-- Captions table: stores VLM-generated captions/descriptions
CREATE TABLE IF NOT EXISTS captions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id INTEGER NOT NULL,
  caption TEXT NOT NULL,
  frame_time REAL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
);

-- Transcripts table: stores Whisper-generated transcripts for videos
CREATE TABLE IF NOT EXISTS transcripts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  start_time REAL NOT NULL,
  end_time REAL NOT NULL,
  source TEXT NOT NULL DEFAULT 'local_whisper' CHECK (source IN ('gemini', 'local_whisper', 'manual')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
);

-- Video segments table: stores Gemini video understanding results per 60s segment
CREATE TABLE IF NOT EXISTS video_segments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id INTEGER NOT NULL,
  segment_index INTEGER NOT NULL,
  start_time REAL NOT NULL,
  end_time REAL NOT NULL,
  description TEXT,
  tags_json TEXT,
  key_moments_json TEXT,
  structured_metadata_json TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
  UNIQUE(asset_id, segment_index)
);

-- Embeddings table: stores vector embeddings for semantic search
CREATE TABLE IF NOT EXISTS embeddings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  asset_id INTEGER NOT NULL,
  caption_id INTEGER,
  embedding BLOB NOT NULL,
  embedding_type TEXT NOT NULL CHECK (embedding_type IN ('caption', 'transcript', 'combined', 'keyframe')),
  dimension INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
  FOREIGN KEY (caption_id) REFERENCES captions(id) ON DELETE CASCADE
);

-- Schema version tracking
CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY,
  applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_assets_path ON assets(path);
CREATE INDEX IF NOT EXISTS idx_assets_workspace ON assets(workspace_id);
CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(processing_status);
CREATE INDEX IF NOT EXISTS idx_workspaces_path ON workspaces(folder_path);
CREATE INDEX IF NOT EXISTS idx_tags_asset_id ON tags(asset_id);
CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);
CREATE INDEX IF NOT EXISTS idx_captions_asset_id ON captions(asset_id);
CREATE INDEX IF NOT EXISTS idx_transcripts_asset_id ON transcripts(asset_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_asset_id ON embeddings(asset_id);
CREATE INDEX IF NOT EXISTS idx_video_segments_asset_id ON video_segments(asset_id);

-- Full-text search virtual table for tags and captions
-- Note: Not using contentless mode so we can easily update/delete
CREATE VIRTUAL TABLE IF NOT EXISTS assets_fts USING fts5(
  path,
  tags,
  captions,
  transcripts,
  tokenize='porter'
);
`;

// Types for database records
export type AssetMediaType = 'image' | 'video' | 'audio' | 'document';

export interface Asset {
  id: number;
  workspace_id: number | null;
  path: string;
  type: AssetMediaType;
  file_size: number | null;
  file_hash: string | null;
  display_name: string | null;
  duration: number | null;
  created_at: string;
  processed_at: string | null;
  processing_status: 'pending' | 'processing' | 'completed' | 'failed';
}

export interface Tag {
  id: number;
  asset_id: number;
  tag: string;
  confidence: number;
  source: 'vlm' | 'manual' | 'whisper';
  created_at: string;
}

export interface Caption {
  id: number;
  asset_id: number;
  caption: string;
  frame_time: number;
  created_at: string;
}

export interface Transcript {
  id: number;
  asset_id: number;
  text: string;
  start_time: number;
  end_time: number;
  source: 'gemini' | 'local_whisper' | 'manual';
  created_at: string;
}

export interface Embedding {
  id: number;
  asset_id: number;
  caption_id: number | null;
  embedding: Buffer;
  embedding_type: 'caption' | 'transcript' | 'combined' | 'keyframe';
  dimension: number;
  created_at: string;
}

export interface VideoSegment {
  id: number;
  asset_id: number;
  segment_index: number;
  start_time: number;
  end_time: number;
  description: string | null;
  tags_json: string | null;
  key_moments_json: string | null;
  structured_metadata_json?: string | null;
  created_at: string;
}

// Workspace type
export interface Workspace {
  id: number;
  name: string;
  folder_path: string;
  context_prompt: string | null;
  created_at: string;
  last_accessed: string;
  asset_count: number;
  /** First indexed video in this project (for home grid preview); not a DB column on `workspaces`. */
  preview_video_path?: string | null;
}

// Search result type
export interface SearchResult {
  asset: Asset;
  tags: Tag[];
  captions: Caption[];
  score: number;
}
