import Database from 'better-sqlite3';
import path from 'node:path';
import { app } from 'electron';
import * as sqliteVec from 'sqlite-vec';
import { 
  CREATE_TABLES_SQL, 
  SCHEMA_VERSION,
  type Asset, 
  type AssetMediaType,
  type Tag, 
  type Caption, 
  type Transcript, 
  type Embedding,
  type SearchResult,
  type Workspace,
  type VideoSegment
} from './schema';

// Re-export types
export type { Asset, AssetMediaType, Tag, Caption, Transcript, Embedding, SearchResult, Workspace, VideoSegment };

let db: Database.Database | null = null;

/** MiniLM / Xenova embedding width — must match vec0 tables */
const EMBEDDING_DIM = 384;

/** True when sqlite-vec extension loaded (ANN search); else cosine fallback */
let vecLoaded = false;

export function isSqliteVecLoaded(): boolean {
  return vecLoaded;
}

/**
 * Get the database file path in the user data directory
 */
function getDatabasePath(): string {
  const userDataPath = app.getPath('userData');
  return path.join(userDataPath, 'assets.db');
}

/**
 * Initialize the database connection and create tables
 */
export function initDatabase(): Database.Database {
  if (db) return db;

  const dbPath = getDatabasePath();
  console.log('[Database] Initializing database at:', dbPath);

  db = new Database(dbPath);
  
  // Enable WAL mode for better concurrent access
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Create tables
  db.exec(CREATE_TABLES_SQL);

  // Migration: add caption_id and keyframe type to embeddings (for existing DBs)
  migrateToKeyframeEmbeddings(db);

  // Check and update schema version
  const versionRow = db.prepare('SELECT version FROM schema_version ORDER BY version DESC LIMIT 1').get() as { version: number } | undefined;
  
  if (!versionRow) {
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(SCHEMA_VERSION);
    console.log('[Database] Schema version set to:', SCHEMA_VERSION);
  } else if (versionRow.version < SCHEMA_VERSION) {
    console.log('[Database] Running migrations from', versionRow.version, 'to', SCHEMA_VERSION);
    
    // Migration from v1 to v2: Recreate FTS table (was contentless, now regular)
    if (versionRow.version < 2) {
      try {
        db.exec('DROP TABLE IF EXISTS assets_fts');
        db.exec(`
          CREATE VIRTUAL TABLE IF NOT EXISTS assets_fts USING fts5(
            path, tags, captions, transcripts, tokenize='porter'
          )
        `);
        console.log('[Database] Migrated FTS table to v2');
      } catch (error) {
        console.error('[Database] FTS migration failed:', error);
      }
    }
    
    // Migration from v2 to v3: Add workspaces support
    if (versionRow.version < 3) {
      try {
        // Create workspaces table
        db.exec(`
          CREATE TABLE IF NOT EXISTS workspaces (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            folder_path TEXT UNIQUE NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
            asset_count INTEGER DEFAULT 0
          )
        `);
        
        // Check if workspace_id column already exists
        const tableInfo = db.prepare("PRAGMA table_info(assets)").all() as Array<{ name: string }>;
        const hasWorkspaceId = tableInfo.some(col => col.name === 'workspace_id');
        
        if (!hasWorkspaceId) {
          // Add workspace_id column to assets (nullable for backward compatibility)
          db.exec('ALTER TABLE assets ADD COLUMN workspace_id INTEGER');
          console.log('[Database] Added workspace_id column to assets');
        } else {
          console.log('[Database] workspace_id column already exists');
        }
        
        db.exec('CREATE INDEX IF NOT EXISTS idx_assets_workspace ON assets(workspace_id)');
        db.exec('CREATE INDEX IF NOT EXISTS idx_workspaces_path ON workspaces(folder_path)');
        
        console.log('[Database] Migrated to workspaces (v3)');
      } catch (error) {
        console.error('[Database] Workspaces migration failed:', error);
        throw error; // Re-throw to prevent schema version update
      }
    }
    
    // Migration from v3 to v4: Add context_prompt to workspaces
    if (versionRow.version < 4) {
      try {
        const tableInfo = db.prepare("PRAGMA table_info(workspaces)").all() as Array<{ name: string }>;
        const hasContextPrompt = tableInfo.some(col => col.name === 'context_prompt');
        
        if (!hasContextPrompt) {
          db.exec('ALTER TABLE workspaces ADD COLUMN context_prompt TEXT');
          console.log('[Database] Added context_prompt column to workspaces');
        } else {
          console.log('[Database] context_prompt column already exists');
        }
        
        console.log('[Database] Migrated to v4 (context_prompt)');
      } catch (error) {
        console.error('[Database] Context prompt migration failed:', error);
        throw error;
      }
    }
    
    // Migration from v4 to v5: Add video_segments table
    if (versionRow.version < 5) {
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS video_segments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            asset_id INTEGER NOT NULL,
            segment_index INTEGER NOT NULL,
            start_time REAL NOT NULL,
            end_time REAL NOT NULL,
            description TEXT,
            tags_json TEXT,
            key_moments_json TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
            UNIQUE(asset_id, segment_index)
          );
          CREATE INDEX IF NOT EXISTS idx_video_segments_asset_id ON video_segments(asset_id);
        `);
        console.log('[Database] Migrated to v5 (video_segments)');
      } catch (error) {
        console.error('[Database] Video segments migration failed:', error);
        throw error;
      }
    }

    // Migration from v5 to v6: structured_metadata_json on video_segments
    if (versionRow.version < 6) {
      try {
        const cols = db.prepare('PRAGMA table_info(video_segments)').all() as Array<{ name: string }>;
        const hasStruct = cols.some((c) => c.name === 'structured_metadata_json');
        if (!hasStruct) {
          db.exec('ALTER TABLE video_segments ADD COLUMN structured_metadata_json TEXT');
          console.log('[Database] Added structured_metadata_json to video_segments');
        }
        console.log('[Database] Migrated to v6 (structured_metadata_json)');
      } catch (error) {
        console.error('[Database] v6 migration failed:', error);
        throw error;
      }
    }

    // Migration from v7 to v8: assets — audio/document types, display_name, duration (rebuild table for CHECK)
    if (versionRow.version < 8) {
      try {
        migrateToV8Assets(db);
        console.log('[Database] Migrated to v8 (assets columns + type CHECK)');
      } catch (error) {
        console.error('[Database] v8 migration failed:', error);
        throw error;
      }
    }
    
    // Update schema version only if all migrations succeed
    db.prepare('UPDATE schema_version SET version = ?').run(SCHEMA_VERSION);
    
    // Only insert schema version if it doesn't exist (for fresh installs)
    if (!versionRow) {
      db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(SCHEMA_VERSION);
    }
  }

  // Verify schema integrity
  verifySchemaIntegrity(db);

  initSqliteVecExtension(db);

  console.log('[Database] Database initialized successfully');
  return db;
}

/**
 * v8: Rebuild assets table with extended type CHECK and display_name + duration columns.
 * Preserves row ids so FKs from tags/captions/transcripts/embeddings remain valid.
 */
function migrateToV8Assets(database: Database.Database): void {
  const cols = database.prepare('PRAGMA table_info(assets)').all() as Array<{ name: string }>;
  if (cols.some((c) => c.name === 'display_name')) {
    console.log('[Database] v8 assets migration already applied');
    return;
  }

  database.exec('PRAGMA foreign_keys = OFF');
  database.exec('BEGIN TRANSACTION');

  try {
    database.exec(`
      CREATE TABLE assets_new (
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

      INSERT INTO assets_new (
        id, workspace_id, path, type, file_size, file_hash,
        display_name, duration, created_at, processed_at, processing_status
      )
      SELECT
        id, workspace_id, path, type, file_size, file_hash,
        NULL, NULL, created_at, processed_at, processing_status
      FROM assets;

      DROP TABLE assets;
      ALTER TABLE assets_new RENAME TO assets;

      CREATE INDEX IF NOT EXISTS idx_assets_path ON assets(path);
      CREATE INDEX IF NOT EXISTS idx_assets_workspace ON assets(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(processing_status);
    `);

    database.exec('COMMIT');
    console.log('[Database] assets table rebuilt for v8');
  } catch (err) {
    try {
      database.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  } finally {
    database.exec('PRAGMA foreign_keys = ON');
  }
}

/**
 * Migration: add caption_id and 'keyframe' embedding type to embeddings table.
 * Safe to run multiple times (idempotent).
 */
export function migrateToKeyframeEmbeddings(database: Database.Database): void {
  try {
    const columns = database.prepare('PRAGMA table_info(embeddings)').all() as Array<{ name: string }>;
    const hasCaptionId = columns.some(col => col.name === 'caption_id');

    if (hasCaptionId) {
      console.log('[Database] Keyframe embeddings migration already applied');
      database.exec('CREATE INDEX IF NOT EXISTS idx_embeddings_caption_id ON embeddings(caption_id)');
      return;
    }

    console.log('[Database] Applying keyframe embeddings migration...');

    database.exec(`
      CREATE TABLE embeddings_new (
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

      INSERT INTO embeddings_new (id, asset_id, caption_id, embedding, embedding_type, dimension, created_at)
      SELECT id, asset_id, NULL, embedding, embedding_type, dimension, created_at
      FROM embeddings;

      DROP TABLE embeddings;
      ALTER TABLE embeddings_new RENAME TO embeddings;

      CREATE INDEX IF NOT EXISTS idx_embeddings_caption_id ON embeddings(caption_id);
      CREATE INDEX IF NOT EXISTS idx_embeddings_asset_id ON embeddings(asset_id);
    `);

    console.log('[Database] Keyframe embeddings migration completed');
  } catch (error) {
    console.error('[Database] Keyframe embeddings migration failed:', error);
    throw error;
  }
}

function rebuildVecCombined(database: Database.Database): void {
  database.exec('DROP TABLE IF EXISTS vec_combined');
  database.exec(`CREATE VIRTUAL TABLE vec_combined USING vec0(embedding float[${EMBEDDING_DIM}])`);
  const rows = database
    .prepare(
      `SELECT id, embedding FROM embeddings WHERE embedding_type = 'combined' AND dimension = ?`
    )
    .all(EMBEDDING_DIM) as Array<{ id: number; embedding: Buffer }>;
  const ins = database.prepare('INSERT INTO vec_combined(rowid, embedding) VALUES (?, ?)');
  for (const row of rows) {
    const emb = new Float32Array(
      row.embedding.buffer,
      row.embedding.byteOffset,
      row.embedding.byteLength / 4
    );
    if (emb.length !== EMBEDDING_DIM) continue;
    ins.run(row.id, emb);
  }
}

function rebuildVecKeyframes(database: Database.Database): void {
  database.exec('DROP TABLE IF EXISTS vec_keyframes');
  database.exec(`CREATE VIRTUAL TABLE vec_keyframes USING vec0(embedding float[${EMBEDDING_DIM}])`);
  const rows = database
    .prepare(
      `SELECT id, embedding FROM embeddings WHERE embedding_type = 'keyframe' AND dimension = ?`
    )
    .all(EMBEDDING_DIM) as Array<{ id: number; embedding: Buffer }>;
  const ins = database.prepare('INSERT INTO vec_keyframes(rowid, embedding) VALUES (?, ?)');
  for (const row of rows) {
    const emb = new Float32Array(
      row.embedding.buffer,
      row.embedding.byteOffset,
      row.embedding.byteLength / 4
    );
    if (emb.length !== EMBEDDING_DIM) continue;
    ins.run(row.id, emb);
  }
}

function ensureVecTriggers(database: Database.Database): void {
  database.exec(`
    DROP TRIGGER IF EXISTS trg_vec_del_combined;
    DROP TRIGGER IF EXISTS trg_vec_del_kf;
    CREATE TRIGGER trg_vec_del_combined AFTER DELETE ON embeddings
    WHEN OLD.embedding_type = 'combined'
    BEGIN DELETE FROM vec_combined WHERE rowid = OLD.id; END;
    CREATE TRIGGER trg_vec_del_kf AFTER DELETE ON embeddings
    WHEN OLD.embedding_type = 'keyframe'
    BEGIN DELETE FROM vec_keyframes WHERE rowid = OLD.id; END;
  `);
}

function syncVecEmbeddingsIfNeeded(database: Database.Database): void {
  const expectedC =
    (
      database
        .prepare(`SELECT COUNT(*) as c FROM embeddings WHERE embedding_type = 'combined' AND dimension = ?`)
        .get(EMBEDDING_DIM) as { c: number }
    ).c ?? 0;
  const actualC = (database.prepare(`SELECT COUNT(*) as c FROM vec_combined`).get() as { c: number }).c ?? 0;
  if (expectedC !== actualC) {
    console.log('[Database] Rebuilding vec_combined (rows:', actualC, '→', expectedC, ')');
    rebuildVecCombined(database);
    ensureVecTriggers(database);
  }

  const expectedK =
    (
      database
        .prepare(`SELECT COUNT(*) as c FROM embeddings WHERE embedding_type = 'keyframe' AND dimension = ?`)
        .get(EMBEDDING_DIM) as { c: number }
    ).c ?? 0;
  const actualK = (database.prepare(`SELECT COUNT(*) as c FROM vec_keyframes`).get() as { c: number }).c ?? 0;
  if (expectedK !== actualK) {
    console.log('[Database] Rebuilding vec_keyframes (rows:', actualK, '→', expectedK, ')');
    rebuildVecKeyframes(database);
    ensureVecTriggers(database);
  }
}

function ensureVecTables(database: Database.Database): void {
  if (!vecLoaded) return;
  const hasCombined = database
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vec_combined'")
    .get() as { name: string } | undefined;
  const hasKeyframes = database
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='vec_keyframes'")
    .get() as { name: string } | undefined;
  if (!hasCombined) {
    database.exec(`CREATE VIRTUAL TABLE vec_combined USING vec0(embedding float[${EMBEDDING_DIM}])`);
  }
  if (!hasKeyframes) {
    database.exec(`CREATE VIRTUAL TABLE vec_keyframes USING vec0(embedding float[${EMBEDDING_DIM}])`);
  }
  if (!hasCombined || !hasKeyframes) {
    ensureVecTriggers(database);
  }
  syncVecEmbeddingsIfNeeded(database);
}

function initSqliteVecExtension(database: Database.Database): void {
  try {
    sqliteVec.load(database);
    vecLoaded = true;
    ensureVecTables(database);
    console.log('[Database] sqlite-vec extension loaded');
  } catch (err) {
    vecLoaded = false;
    console.warn(
      '[Database] sqlite-vec not available (ANN disabled, using cosine fallback):',
      err instanceof Error ? err.message : err
    );
  }
}

/**
 * Verify schema integrity and fix if needed
 * Always ensures workspace_id column and workspaces table exist
 */
function verifySchemaIntegrity(database: Database.Database): void {
  try {
    // Check if workspace_id column exists
    const tableInfo = database.prepare("PRAGMA table_info(assets)").all() as Array<{ name: string; type: string }>;
    const hasWorkspaceId = tableInfo.some(col => col.name === 'workspace_id');
    
    // Check if workspaces table exists
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='workspaces'").get() as { name: string } | undefined;
    const hasWorkspacesTable = !!tables;
    
    // Always ensure workspaces table exists (regardless of version)
    if (!hasWorkspacesTable) {
      console.warn('[Database] Schema inconsistency: workspaces table missing, creating...');
      database.exec(`
        CREATE TABLE IF NOT EXISTS workspaces (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          folder_path TEXT UNIQUE NOT NULL,
          context_prompt TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
          asset_count INTEGER DEFAULT 0
        )
      `);
      database.exec('CREATE INDEX IF NOT EXISTS idx_workspaces_path ON workspaces(folder_path)');
      console.log('[Database] Workspaces table created');
    }
    
    // Always ensure workspace_id column exists (regardless of version)
    if (!hasWorkspaceId) {
      console.warn('[Database] Schema inconsistency: workspace_id column missing, adding...');
      try {
        database.exec('ALTER TABLE assets ADD COLUMN workspace_id INTEGER');
        database.exec('CREATE INDEX IF NOT EXISTS idx_assets_workspace ON assets(workspace_id)');
        console.log('[Database] workspace_id column added to assets table');
      } catch (alterError: any) {
        // Column might already exist due to race condition
        if (!alterError.message?.includes('duplicate column name')) {
          console.error('[Database] Failed to add workspace_id column:', alterError);
        }
      }
    }

    // Always ensure transcripts.source exists. This was originally inside the version < SCHEMA_VERSION
    // branch below; DBs bumped to v8 before this ALTER ran never received the column (SQLITE_ERROR:
    // table transcripts has no column named source).
    {
      const transcriptsTable = database
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='transcripts'")
        .get() as { name: string } | undefined;
      if (transcriptsTable) {
        const transcriptsCols = database.prepare('PRAGMA table_info(transcripts)').all() as Array<{ name: string }>;
        const hasTranscriptSource = transcriptsCols.some((col) => col.name === 'source');
        if (!hasTranscriptSource) {
          try {
            database.exec(`ALTER TABLE transcripts ADD COLUMN source TEXT NOT NULL DEFAULT 'gemini'`);
            console.log('[Database] Added source column to transcripts table (schema repair)');
          } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : String(error);
            if (!msg.includes('duplicate column name')) {
              console.error('[Database] Failed to add source column to transcripts:', error);
            }
          }
        }
      }
    }
    
    // Update schema version if needed
    const versionRow = database.prepare('SELECT version FROM schema_version ORDER BY version DESC LIMIT 1').get() as { version: number } | undefined;
    if (!versionRow || versionRow.version < SCHEMA_VERSION) {
      // Ensure context_prompt column exists (v4)
      const tableInfo = database.prepare("PRAGMA table_info(workspaces)").all() as Array<{ name: string }>;
      const hasContextPrompt = tableInfo.some(col => col.name === 'context_prompt');
      
      if (!hasContextPrompt) {
        try {
          database.exec('ALTER TABLE workspaces ADD COLUMN context_prompt TEXT');
          console.log('[Database] Added context_prompt column in verifySchemaIntegrity');
        } catch (error: any) {
          if (!error.message?.includes('duplicate column name')) {
            console.error('[Database] Failed to add context_prompt column:', error);
          }
        }
      }

      // Ensure video_segments table exists (v5)
      const videoSegmentsTable = database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='video_segments'").get();
      if (!videoSegmentsTable) {
        try {
          database.exec(`
            CREATE TABLE IF NOT EXISTS video_segments (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              asset_id INTEGER NOT NULL,
              segment_index INTEGER NOT NULL,
              start_time REAL NOT NULL,
              end_time REAL NOT NULL,
              description TEXT,
              tags_json TEXT,
              key_moments_json TEXT,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
              UNIQUE(asset_id, segment_index)
            );
            CREATE INDEX IF NOT EXISTS idx_video_segments_asset_id ON video_segments(asset_id);
          `);
          console.log('[Database] Created video_segments table in verifySchemaIntegrity');
        } catch (error) {
          console.error('[Database] Failed to create video_segments table:', error);
        }
      }
      
      // Update or insert schema version
      if (versionRow) {
        database.prepare('UPDATE schema_version SET version = ?').run(SCHEMA_VERSION);
      } else {
        database.prepare('INSERT INTO schema_version (version) VALUES (?)').run(SCHEMA_VERSION);
      }
      console.log('[Database] Schema version updated to', SCHEMA_VERSION);
    }
  } catch (error) {
    console.error('[Database] Schema verification failed:', error);
    throw error; // Re-throw to ensure migration issues are caught
  }
}

/**
 * Get the database instance
 */
export function getDatabase(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}

/**
 * Close the database connection
 */
export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
    console.log('[Database] Database closed');
  }
}

// ============ Workspace Operations ============

/**
 * Ensure workspace_id column exists (safety check)
 */
function ensureWorkspaceIdColumn(database: Database.Database): void {
  try {
    const tableInfo = database.prepare("PRAGMA table_info(assets)").all() as Array<{ name: string }>;
    const hasWorkspaceId = tableInfo.some(col => col.name === 'workspace_id');
    
    if (!hasWorkspaceId) {
      console.warn('[Database] workspace_id column missing in upsertWorkspace, adding now...');
      database.exec('ALTER TABLE assets ADD COLUMN workspace_id INTEGER');
      database.exec('CREATE INDEX IF NOT EXISTS idx_assets_workspace ON assets(workspace_id)');
    }
  } catch (error: any) {
    if (!error.message?.includes('duplicate column name')) {
      console.error('[Database] Error ensuring workspace_id column:', error);
    }
  }
}

/**
 * Create or update a workspace
 */
export function upsertWorkspace(folderPath: string, name?: string): Workspace {
  const database = getDatabase();
  
  // Safety check: ensure workspace_id column exists before using it
  ensureWorkspaceIdColumn(database);
  
  // Generate name from folder path if not provided
  const workspaceName = name || path.basename(folderPath);
  
  const existing = database.prepare('SELECT * FROM workspaces WHERE folder_path = ?').get(folderPath) as Workspace | undefined;
  
  if (existing) {
    // Update last accessed time
    database.prepare('UPDATE workspaces SET last_accessed = CURRENT_TIMESTAMP WHERE id = ?').run(existing.id);
    
    // Update asset count (workspace_id column is now guaranteed to exist)
    const assetCount = database.prepare('SELECT COUNT(*) as count FROM assets WHERE workspace_id = ?').get(existing.id) as { count: number };
    database.prepare('UPDATE workspaces SET asset_count = ? WHERE id = ?').run(assetCount.count, existing.id);
    
    return database.prepare('SELECT * FROM workspaces WHERE id = ?').get(existing.id) as Workspace;
  }
  
  const result = database.prepare(`
    INSERT INTO workspaces (name, folder_path, context_prompt)
    VALUES (?, ?, NULL)
  `).run(workspaceName, folderPath);
  
  return database.prepare('SELECT * FROM workspaces WHERE id = ?').get(result.lastInsertRowid) as Workspace;
}

/**
 * Get all workspaces, ordered by last accessed.
 * Includes `preview_video_path`: first indexed video asset path per workspace (for home thumbnails).
 */
export function getAllWorkspaces(): Workspace[] {
  const database = getDatabase();
  return database
    .prepare(
      `
    SELECT
      w.id,
      w.name,
      w.folder_path,
      w.context_prompt,
      w.created_at,
      w.last_accessed,
      w.asset_count,
      (
        SELECT a.path
        FROM assets a
        WHERE a.workspace_id = w.id AND a.type = 'video'
        ORDER BY a.path ASC
        LIMIT 1
      ) AS preview_video_path
    FROM workspaces w
    ORDER BY w.last_accessed DESC
  `
    )
    .all() as Workspace[];
}

/**
 * Get workspace by ID
 */
export function getWorkspaceById(id: number): Workspace | undefined {
  const database = getDatabase();
  return database.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Workspace | undefined;
}

/**
 * Get workspace by folder path
 */
export function getWorkspaceByPath(folderPath: string): Workspace | undefined {
  const database = getDatabase();
  return database.prepare('SELECT * FROM workspaces WHERE folder_path = ?').get(folderPath) as Workspace | undefined;
}

/**
 * Update workspace name
 */
export function updateWorkspaceName(id: number, name: string): void {
  const database = getDatabase();
  database.prepare('UPDATE workspaces SET name = ? WHERE id = ?').run(name, id);
}

/**
 * Update workspace context prompt
 */
export function updateWorkspaceContext(id: number, contextPrompt: string | null): void {
  const database = getDatabase();
  database.prepare('UPDATE workspaces SET context_prompt = ? WHERE id = ?').run(contextPrompt, id);
}

/**
 * Delete a workspace and all its assets
 */
export function deleteWorkspace(id: number): void {
  const database = getDatabase();
  database.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
  // Assets will be cascade deleted due to foreign key
}

/**
 * Update workspace asset count
 */
export function updateWorkspaceAssetCount(workspaceId: number): void {
  const database = getDatabase();
  const assetCount = database.prepare('SELECT COUNT(*) as count FROM assets WHERE workspace_id = ?').get(workspaceId) as { count: number };
  database.prepare('UPDATE workspaces SET asset_count = ? WHERE id = ?').run(assetCount.count, workspaceId);
}

// ============ Asset Operations ============

/**
 * Insert or update an asset
 */
export function upsertAsset(assetPath: string, type: AssetMediaType, fileSize?: number, workspaceId?: number | null): Asset {
  const database = getDatabase();
  
  // Check for existing asset (by workspace_id + path or just path if workspace_id is null)
  const existing = workspaceId !== null && workspaceId !== undefined
    ? database.prepare('SELECT * FROM assets WHERE workspace_id = ? AND path = ?').get(workspaceId, assetPath) as Asset | undefined
    : database.prepare('SELECT * FROM assets WHERE workspace_id IS NULL AND path = ?').get(assetPath) as Asset | undefined;
  
  if (existing) {
    return existing;
  }

  const result = database.prepare(`
    INSERT INTO assets (workspace_id, path, type, file_size, processing_status)
    VALUES (?, ?, ?, ?, 'pending')
  `).run(workspaceId || null, assetPath, type, fileSize || null);

  return database.prepare('SELECT * FROM assets WHERE id = ?').get(result.lastInsertRowid) as Asset;
}

/**
 * All assets belonging to a project (workspace).
 */
export function getProjectAssets(workspaceId: number): Asset[] {
  const database = getDatabase();
  return database
    .prepare('SELECT * FROM assets WHERE workspace_id = ? ORDER BY path')
    .all(workspaceId) as Asset[];
}

/**
 * Register an asset for a project (same as upsert + count update caller-side).
 */
export function addAssetToProject(
  workspaceId: number,
  assetPath: string,
  type: AssetMediaType,
  fileSize?: number | null
): Asset {
  const asset = upsertAsset(assetPath, type, fileSize ?? undefined, workspaceId);
  updateWorkspaceAssetCount(workspaceId);
  return asset;
}

/**
 * Look up a project asset by workspace and path (tries resolved path if no exact match).
 */
export function getProjectAssetByWorkspaceAndPath(workspaceId: number, assetPath: string): Asset | undefined {
  const database = getDatabase();
  const direct = database
    .prepare('SELECT * FROM assets WHERE workspace_id = ? AND path = ?')
    .get(workspaceId, assetPath) as Asset | undefined;
  if (direct) return direct;
  const resolved = path.resolve(assetPath);
  if (resolved !== assetPath) {
    return database
      .prepare('SELECT * FROM assets WHERE workspace_id = ? AND path = ?')
      .get(workspaceId, resolved) as Asset | undefined;
  }
  return undefined;
}

/**
 * Remove asset row, FTS row, and refresh workspace asset count. Does not delete the file on disk.
 */
export function deleteProjectAssetById(assetId: number, workspaceId: number): boolean {
  const database = getDatabase();
  const row = database
    .prepare('SELECT id FROM assets WHERE id = ? AND workspace_id = ?')
    .get(assetId, workspaceId) as { id: number } | undefined;
  if (!row) return false;
  try {
    database.prepare('DELETE FROM assets_fts WHERE rowid = ?').run(assetId);
  } catch (e) {
    console.error('[Database] FTS delete failed', assetId, e);
  }
  database.prepare('DELETE FROM assets WHERE id = ?').run(assetId);
  updateWorkspaceAssetCount(workspaceId);
  return true;
}

/**
 * Pending indexing for a specific project.
 */
export function getPendingAssetsForWorkspace(workspaceId: number): Asset[] {
  const database = getDatabase();
  return database
    .prepare(
      `SELECT * FROM assets WHERE workspace_id = ? AND processing_status = 'pending' ORDER BY path`
    )
    .all(workspaceId) as Asset[];
}

export function updateAssetDisplayName(assetId: number, displayName: string | null): void {
  const database = getDatabase();
  database.prepare('UPDATE assets SET display_name = ? WHERE id = ?').run(displayName, assetId);
}

export function updateAssetDuration(assetId: number, durationSec: number | null): void {
  const database = getDatabase();
  database.prepare('UPDATE assets SET duration = ? WHERE id = ?').run(durationSec, assetId);
}

/**
 * Get an asset by path
 */
export function getAssetByPath(assetPath: string): Asset | undefined {
  const database = getDatabase();
  return database.prepare('SELECT * FROM assets WHERE path = ?').get(assetPath) as Asset | undefined;
}

/**
 * Get an asset by ID
 */
export function getAssetById(id: number): Asset | undefined {
  const database = getDatabase();
  return database.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Asset | undefined;
}

/**
 * Get all completed video assets (for keyframe embedding reprocess)
 */
export function getCompletedVideoAssets(): Array<{ id: number; path: string }> {
  const database = getDatabase();
  return database.prepare(
    `SELECT id, path FROM assets WHERE type = 'video' AND processing_status = 'completed'`
  ).all() as Array<{ id: number; path: string }>;
}

/**
 * Update asset processing status
 */
export function updateAssetStatus(id: number, status: Asset['processing_status']): void {
  const database = getDatabase();
  const processedAt = status === 'completed' ? new Date().toISOString() : null;
  database.prepare(`
    UPDATE assets SET processing_status = ?, processed_at = ? WHERE id = ?
  `).run(status, processedAt, id);
}

/**
 * Get pending assets for processing
 */
export function getPendingAssets(limit = 10): Asset[] {
  const database = getDatabase();
  return database.prepare(`
    SELECT * FROM assets WHERE processing_status = 'pending' LIMIT ?
  `).all(limit) as Asset[];
}

/**
 * Reset all "processing" status back to "pending" (for app restart recovery)
 */
export function resetProcessingStatus(): number {
  const database = getDatabase();
  const result = database.prepare(`
    UPDATE assets SET processing_status = 'pending' WHERE processing_status = 'processing'
  `).run();
  return result.changes;
}

/**
 * Check if there are any pending assets
 */
export function hasPendingAssets(): boolean {
  const database = getDatabase();
  const result = database.prepare(`
    SELECT COUNT(*) as count FROM assets WHERE processing_status = 'pending'
  `).get() as { count: number };
  return (result?.count || 0) > 0;
}

/**
 * Get all assets with their tags
 */
export function getAssetsWithTags(paths?: string[]): Array<Asset & { tags: string[] }> {
  const database = getDatabase();
  
  let assets: Asset[];
  if (paths && paths.length > 0) {
    const placeholders = paths.map(() => '?').join(',');
    assets = database.prepare(`SELECT * FROM assets WHERE path IN (${placeholders})`).all(...paths) as Asset[];
  } else {
    assets = database.prepare('SELECT * FROM assets').all() as Asset[];
  }

  return assets.map(asset => {
    const tags = database.prepare('SELECT tag FROM tags WHERE asset_id = ?').all(asset.id) as { tag: string }[];
    return {
      ...asset,
      tags: tags.map(t => t.tag)
    };
  });
}

// ============ Tag Operations ============

/**
 * Add tags to an asset
 */
export function addTags(assetId: number, tags: Array<{ tag: string; confidence?: number; source: Tag['source'] }>): void {
  const database = getDatabase();
  const stmt = database.prepare(`
    INSERT OR IGNORE INTO tags (asset_id, tag, confidence, source)
    VALUES (?, ?, ?, ?)
  `);

  const insertMany = database.transaction((tagsToInsert: typeof tags) => {
    for (const { tag, confidence = 1.0, source } of tagsToInsert) {
      stmt.run(assetId, tag.toLowerCase().trim(), confidence, source);
    }
  });

  insertMany(tags);
}

/**
 * Get tags for an asset
 */
export function getTagsForAsset(assetId: number): Tag[] {
  const database = getDatabase();
  return database.prepare('SELECT * FROM tags WHERE asset_id = ?').all(assetId) as Tag[];
}

/**
 * Delete tags for an asset (for regeneration)
 */
export function deleteTagsForAsset(assetId: number, source?: Tag['source']): void {
  const database = getDatabase();
  if (source) {
    database.prepare('DELETE FROM tags WHERE asset_id = ? AND source = ?').run(assetId, source);
  } else {
    database.prepare('DELETE FROM tags WHERE asset_id = ?').run(assetId);
  }
}

// ============ Caption Operations ============

/**
 * Add a caption to an asset
 */
export function addCaption(assetId: number, caption: string, frameTime = 0): Caption {
  const database = getDatabase();
  const result = database.prepare(`
    INSERT INTO captions (asset_id, caption, frame_time)
    VALUES (?, ?, ?)
  `).run(assetId, caption, frameTime);

  return database.prepare('SELECT * FROM captions WHERE id = ?').get(result.lastInsertRowid) as Caption;
}

/**
 * Get captions for an asset
 */
export function getCaptionsForAsset(assetId: number): Caption[] {
  const database = getDatabase();
  return database.prepare('SELECT * FROM captions WHERE asset_id = ? ORDER BY frame_time').all(assetId) as Caption[];
}

/**
 * Delete captions for an asset
 */
export function deleteCaptionsForAsset(assetId: number): void {
  const database = getDatabase();
  database.prepare('DELETE FROM captions WHERE asset_id = ?').run(assetId);
}

// ============ Transcript Operations ============

/**
 * Add transcript segments to an asset.
 * @param source  The STT backend that produced the transcript (default: 'local_whisper').
 */
export function addTranscriptSegments(
  assetId: number,
  segments: Array<{ text: string; start_time: number; end_time: number }>,
  source: 'gemini' | 'local_whisper' | 'manual' = 'local_whisper'
): void {
  const database = getDatabase();
  const stmt = database.prepare(`
    INSERT INTO transcripts (asset_id, text, start_time, end_time, source)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertMany = database.transaction((segs: typeof segments) => {
    for (const seg of segs) {
      stmt.run(assetId, seg.text, seg.start_time, seg.end_time, source);
    }
  });

  insertMany(segments);
}

/**
 * Get transcripts for an asset
 */
export function getTranscriptsForAsset(assetId: number): Transcript[] {
  const database = getDatabase();
  return database.prepare('SELECT * FROM transcripts WHERE asset_id = ? ORDER BY start_time').all(assetId) as Transcript[];
}

/**
 * Get full transcript text for an asset
 */
export function getFullTranscript(assetId: number): string {
  const transcripts = getTranscriptsForAsset(assetId);
  return transcripts.map(t => t.text).join(' ');
}

/**
 * Delete transcripts for an asset
 */
export function deleteTranscriptsForAsset(assetId: number): void {
  const database = getDatabase();
  database.prepare('DELETE FROM transcripts WHERE asset_id = ?').run(assetId);
}

// ============ Video Segment Operations ============

/**
 * Insert or update a video segment
 */
export function upsertVideoSegment(
  assetId: number,
  segmentIndex: number,
  startTime: number,
  endTime: number,
  description: string | null,
  tagsJson: string | null,
  keyMomentsJson: string | null,
  structuredMetadataJson?: string | null
): VideoSegment {
  const database = getDatabase();
  database.prepare(`
    INSERT INTO video_segments (asset_id, segment_index, start_time, end_time, description, tags_json, key_moments_json, structured_metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(asset_id, segment_index) DO UPDATE SET
      start_time = excluded.start_time,
      end_time = excluded.end_time,
      description = excluded.description,
      tags_json = excluded.tags_json,
      key_moments_json = excluded.key_moments_json,
      structured_metadata_json = excluded.structured_metadata_json
  `).run(
    assetId,
    segmentIndex,
    startTime,
    endTime,
    description,
    tagsJson,
    keyMomentsJson,
    structuredMetadataJson ?? null
  );

  return database.prepare(
    'SELECT * FROM video_segments WHERE asset_id = ? AND segment_index = ?'
  ).get(assetId, segmentIndex) as VideoSegment;
}

/**
 * Get video segments for an asset
 */
export function getSegmentsForAsset(assetId: number): VideoSegment[] {
  const database = getDatabase();
  return database.prepare(
    'SELECT * FROM video_segments WHERE asset_id = ? ORDER BY segment_index'
  ).all(assetId) as VideoSegment[];
}

/**
 * Delete video segments for an asset
 */
export function deleteSegmentsForAsset(assetId: number): void {
  const database = getDatabase();
  database.prepare('DELETE FROM video_segments WHERE asset_id = ?').run(assetId);
}

const VIDEO_SEGMENT_TIME_EPS = 1e-3;

/**
 * Delete one analyzed video segment and related captions (keyframes), embeddings, and
 * transcript rows overlapping that time range. Remaining segments are renumbered 0..n-1
 * by start time so indices stay contiguous for retry/search.
 */
export function deleteVideoSegmentForAsset(
  assetId: number,
  segmentIndex: number
): { ok: true } | { ok: false; error: string } {
  const database = getDatabase();
  const row = database
    .prepare('SELECT * FROM video_segments WHERE asset_id = ? AND segment_index = ?')
    .get(assetId, segmentIndex) as VideoSegment | undefined;
  if (!row) {
    return { ok: false, error: 'Segment not found' };
  }

  const start = row.start_time;
  const end = row.end_time;

  const run = database.transaction(() => {
    database
      .prepare(
        `DELETE FROM transcripts
         WHERE asset_id = ?
         AND NOT (end_time <= ? OR start_time >= ?)`
      )
      .run(assetId, start, end);

    const captionIds = database
      .prepare(
        `SELECT id FROM captions WHERE asset_id = ? AND ABS(frame_time - ?) < ?`
      )
      .all(assetId, start, VIDEO_SEGMENT_TIME_EPS) as { id: number }[];

    if (captionIds.length > 0) {
      const placeholders = captionIds.map(() => '?').join(',');
      database.prepare(`DELETE FROM captions WHERE id IN (${placeholders})`).run(
        ...captionIds.map((c) => c.id)
      );
    }

    database
      .prepare('DELETE FROM video_segments WHERE asset_id = ? AND segment_index = ?')
      .run(assetId, segmentIndex);

    const remaining = database
      .prepare(
        'SELECT id FROM video_segments WHERE asset_id = ? ORDER BY start_time ASC'
      )
      .all(assetId) as { id: number }[];

    for (let i = 0; i < remaining.length; i++) {
      database
        .prepare('UPDATE video_segments SET segment_index = ? WHERE id = ?')
        .run(-(i + 1), remaining[i].id);
    }
    for (let i = 0; i < remaining.length; i++) {
      database
        .prepare('UPDATE video_segments SET segment_index = ? WHERE id = ?')
        .run(i, remaining[i].id);
    }

    updateFTSIndex(assetId);
  });

  run();

  return { ok: true };
}

/**
 * Get segments for multiple asset paths (for table/list view).
 * Returns flat list of segments with path for each.
 */
export function getSegmentsForPaths(paths: string[]): Array<{
  path: string;
  segmentIndex: number;
  startTime: number;
  endTime: number;
  description: string | null;
  tags: string[];
}> {
  const result: Array<{
    path: string;
    segmentIndex: number;
    startTime: number;
    endTime: number;
    description: string | null;
    tags: string[];
  }> = [];
  for (const assetPath of paths) {
    const asset = getAssetByPath(assetPath);
    if (!asset) continue;
    const segments = getSegmentsForAsset(asset.id);
    for (const seg of segments) {
      let tags: string[] = [];
      if (seg.tags_json) {
        try {
          const parsed = JSON.parse(seg.tags_json);
          tags = Array.isArray(parsed) ? parsed : [];
        } catch {
          // ignore
        }
      }
      result.push({
        path: assetPath,
        segmentIndex: seg.segment_index,
        startTime: seg.start_time,
        endTime: seg.end_time,
        description: seg.description,
        tags,
      });
    }
  }
  return result;
}

/**
 * Get video understanding status for an asset (by path)
 */
export function getVideoUnderstandingStatus(assetPath: string): {
  hasUnderstanding: boolean;
  segmentCount: number;
  processingStatus: Asset['processing_status'];
} {
  const database = getDatabase();
  const asset = getAssetByPath(assetPath);
  if (!asset) {
    return { hasUnderstanding: false, segmentCount: 0, processingStatus: 'pending' };
  }

  const segments = getSegmentsForAsset(asset.id);
  return {
    hasUnderstanding: segments.length > 0,
    segmentCount: segments.length,
    processingStatus: asset.processing_status,
  };
}

/**
 * Rich metadata for asset preview UI (tags, captions, transcript, analysis status).
 */
export function getAssetPreviewDetails(assetPath: string): {
  inDatabase: boolean;
  tags: string[];
  captions: string[];
  transcriptPreview: string;
  understanding: {
    hasUnderstanding: boolean;
    segmentCount: number;
    processingStatus: Asset['processing_status'];
  };
} {
  const understanding = getVideoUnderstandingStatus(assetPath);
  const asset = getAssetByPath(assetPath);
  if (!asset) {
    return {
      inDatabase: false,
      tags: [],
      captions: [],
      transcriptPreview: '',
      understanding,
    };
  }

  const tags = getTagsForAsset(asset.id).map((t) => t.tag);
  const captions = getCaptionsForAsset(asset.id).map((c) => c.caption);
  let transcriptPreview = getFullTranscript(asset.id);
  if (transcriptPreview.length > 2000) {
    transcriptPreview = `${transcriptPreview.slice(0, 2000)}…`;
  }

  return {
    inDatabase: true,
    tags,
    captions,
    transcriptPreview,
    understanding,
  };
}

// ============ Embedding Operations ============

/**
 * Store an embedding for an asset (optionally linked to a caption for keyframe embeddings)
 */
export function storeEmbedding(
  assetId: number,
  captionId: number | null,
  embedding: Float32Array,
  embeddingType: Embedding['embedding_type']
): void {
  const database = getDatabase();
  const buffer = Buffer.from(embedding.buffer);

  if (captionId != null) {
    database.prepare('DELETE FROM embeddings WHERE caption_id = ?').run(captionId);
  } else {
    database
      .prepare('DELETE FROM embeddings WHERE asset_id = ? AND embedding_type = ? AND caption_id IS NULL')
      .run(assetId, embeddingType);
  }

  const insertResult = database
    .prepare(
      `INSERT INTO embeddings (asset_id, caption_id, embedding, embedding_type, dimension)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(assetId, captionId, buffer, embeddingType, embedding.length);

  const newId = Number(insertResult.lastInsertRowid);
  if (vecLoaded && embedding.length === EMBEDDING_DIM) {
    try {
      if (embeddingType === 'combined') {
        database.prepare('INSERT INTO vec_combined(rowid, embedding) VALUES (?, ?)').run(newId, embedding);
      } else if (embeddingType === 'keyframe' && captionId != null) {
        database.prepare('INSERT INTO vec_keyframes(rowid, embedding) VALUES (?, ?)').run(newId, embedding);
      }
    } catch (err) {
      console.warn('[Database] vec index insert failed:', err);
    }
  }
}

/**
 * Store a keyframe embedding (convenience wrapper)
 */
export function storeKeyframeEmbedding(assetId: number, captionId: number, embedding: Float32Array): void {
  storeEmbedding(assetId, captionId, embedding, 'keyframe');
}

/**
 * Get embedding for an asset (asset-level only; for keyframe use caption_id in query)
 */
export function getEmbedding(assetId: number, embeddingType: Embedding['embedding_type']): Float32Array | null {
  const database = getDatabase();
  const row = database
    .prepare(
      `SELECT embedding FROM embeddings WHERE asset_id = ? AND embedding_type = ? AND caption_id IS NULL`
    )
    .get(assetId, embeddingType) as { embedding: Buffer } | undefined;

  if (!row) return null;
  return new Float32Array(row.embedding.buffer, row.embedding.byteOffset, row.embedding.byteLength / 4);
}

// ============ Search Operations ============

/**
 * Update FTS index for an asset
 */
export function updateFTSIndex(assetId: number): void {
  const database = getDatabase();
  const asset = getAssetById(assetId);
  if (!asset) return;

  const tags = getTagsForAsset(assetId).map(t => t.tag).join(' ');
  const captions = getCaptionsForAsset(assetId).map(c => c.caption).join(' ');
  const transcripts = getFullTranscript(assetId);

  try {
    // Delete existing FTS entry if any
    database.prepare('DELETE FROM assets_fts WHERE rowid = ?').run(assetId);

    // Insert new FTS entry
    database.prepare(`
      INSERT INTO assets_fts (rowid, path, tags, captions, transcripts)
      VALUES (?, ?, ?, ?, ?)
    `).run(assetId, asset.path, tags, captions, transcripts);
  } catch (error) {
    // If FTS update fails, log but don't crash - search will just be less accurate
    console.error('[Database] FTS update failed for asset', assetId, error);
  }
}

/**
 * Search assets using full-text search
 */
export function searchAssets(query: string, limit = 50): SearchResult[] {
  const database = getDatabase();
  
  if (!query.trim()) {
    return [];
  }

  // Each word is a quoted FTS string, in which a quote is written twice.
  const ftsQuery = query.trim().split(/\s+/).map(term => `"${term.replace(/"/g, '""')}"*`).join(' OR ');

  try {
    const results = database.prepare(`
      SELECT assets.*, bm25(assets_fts) as score
      FROM assets_fts
      JOIN assets ON assets.id = assets_fts.rowid
      WHERE assets_fts MATCH ?
      ORDER BY score
      LIMIT ?
    `).all(ftsQuery, limit) as Array<Asset & { score: number }>;

    if (results.length === 0) {
      return [];
    }

    // Batch fetch tags and captions for all results
    const assetIds = results.map(r => r.id);
    const placeholders = assetIds.map(() => '?').join(',');
    
    const allTags = database.prepare(`
      SELECT * FROM tags WHERE asset_id IN (${placeholders})
    `).all(...assetIds) as Tag[];
    
    const allCaptions = database.prepare(`
      SELECT * FROM captions WHERE asset_id IN (${placeholders})
    `).all(...assetIds) as Caption[];

    // Group tags and captions by asset_id
    const tagsMap = new Map<number, Tag[]>();
    const captionsMap = new Map<number, Caption[]>();
    
    allTags.forEach(t => {
      if (!tagsMap.has(t.asset_id)) {
        tagsMap.set(t.asset_id, []);
      }
      tagsMap.get(t.asset_id)!.push(t);
    });
    
    allCaptions.forEach(c => {
      if (!captionsMap.has(c.asset_id)) {
        captionsMap.set(c.asset_id, []);
      }
      captionsMap.get(c.asset_id)!.push(c);
    });

    return results.map(result => ({
      asset: result,
      tags: tagsMap.get(result.id) || [],
      captions: captionsMap.get(result.id) || [],
      score: result.score
    }));
  } catch (error) {
    console.error('[Database] Search error:', error);
    return [];
  }
}

/**
 * Compute cosine similarity between two vectors
 */
function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dotProduct / denominator;
}

/**
 * Search assets using vector similarity
 */
/** Top-k similarity: sqlite-vec ANN when available, else cosine + small heap. */
export function searchByEmbedding(queryEmbedding: Float32Array, limit = 20): Array<{ assetId: number; similarity: number }> {
  const database = getDatabase();
  const k = Math.max(1, limit);

  if (vecLoaded && queryEmbedding.length === EMBEDDING_DIM) {
    try {
      const knn = database
        .prepare(
          `
        SELECT rowid, distance FROM vec_combined WHERE embedding MATCH ? ORDER BY distance LIMIT ?
      `
        )
        .all(queryEmbedding, k) as Array<{ rowid: number; distance: number }>;
      const assetStmt = database.prepare('SELECT asset_id FROM embeddings WHERE id = ?');
      const out: Array<{ assetId: number; similarity: number }> = [];
      for (const row of knn) {
        const r = assetStmt.get(row.rowid) as { asset_id: number } | undefined;
        if (!r) continue;
        const dist = Number(row.distance);
        const similarity = 1 / (1 + dist);
        out.push({ assetId: r.asset_id, similarity });
      }
      if (out.length > 0) return out;
    } catch (err) {
      console.warn('[Database] vec_combined search failed, using cosine fallback:', err);
    }
  }

  const embeddings = database.prepare(`
    SELECT asset_id, embedding FROM embeddings WHERE embedding_type = 'combined'
  `).all() as Array<{ asset_id: number; embedding: Buffer }>;

  const heap: Array<{ assetId: number; similarity: number }> = [];

  const pushHeap = (item: { assetId: number; similarity: number }) => {
    if (heap.length < k) {
      heap.push(item);
      heap.sort((a, b) => a.similarity - b.similarity);
      return;
    }
    if (item.similarity > heap[0]!.similarity) {
      heap[0] = item;
      heap.sort((a, b) => a.similarity - b.similarity);
    }
  };

  for (const row of embeddings) {
    const embedding = new Float32Array(row.embedding.buffer, row.embedding.byteOffset, row.embedding.byteLength / 4);
    const similarity = cosineSimilarity(queryEmbedding, embedding);
    pushHeap({ assetId: row.asset_id, similarity });
  }

  return heap.sort((a, b) => b.similarity - a.similarity);
}

/** Keyframe-level search result (asset + matching keyframes with timestamps) */
export interface KeyframeSearchResult {
  asset: Asset;
  matches: Array<{
    captionId: number;
    caption: string;
    frameTime: number;
    score: number;
  }>;
  totalScore: number;
}

/**
 * Search keyframe embeddings by vector similarity
 */
export function searchKeyframesByEmbedding(
  queryEmbedding: Float32Array,
  limit = 50
): Array<{
  assetId: number;
  captionId: number;
  caption: string;
  frameTime: number;
  similarity: number;
}> {
  const database = getDatabase();
  const k = Math.max(1, limit);

  if (vecLoaded && queryEmbedding.length === EMBEDDING_DIM) {
    try {
      const knn = database
        .prepare(
          `
        SELECT rowid, distance FROM vec_keyframes WHERE embedding MATCH ? ORDER BY distance LIMIT ?
      `
        )
        .all(queryEmbedding, k) as Array<{ rowid: number; distance: number }>;
      const rowStmt = database.prepare(
        `
      SELECT e.asset_id, e.caption_id, c.caption, c.frame_time
      FROM embeddings e
      JOIN captions c ON c.id = e.caption_id
      WHERE e.id = ?
    `
      );
      const results: Array<{
        assetId: number;
        captionId: number;
        caption: string;
        frameTime: number;
        similarity: number;
      }> = [];
      for (const row of knn) {
        const r = rowStmt.get(row.rowid) as
          | {
              asset_id: number;
              caption_id: number;
              caption: string;
              frame_time: number;
            }
          | undefined;
        if (!r) continue;
        const dist = Number(row.distance);
        const similarity = 1 / (1 + dist);
        results.push({
          assetId: r.asset_id,
          captionId: r.caption_id,
          caption: r.caption,
          frameTime: r.frame_time,
          similarity,
        });
      }
      if (results.length > 0) return results;
    } catch (err) {
      console.warn('[Database] vec_keyframes search failed, using cosine fallback:', err);
    }
  }

  const keyframes = database
    .prepare(
      `
    SELECT
      e.asset_id,
      e.caption_id,
      e.embedding,
      c.caption,
      c.frame_time
    FROM embeddings e
    JOIN captions c ON c.id = e.caption_id
    WHERE e.embedding_type = 'keyframe'
  `
    )
    .all() as Array<{
    asset_id: number;
    caption_id: number;
    embedding: Buffer;
    caption: string;
    frame_time: number;
  }>;

  const results: Array<{
    assetId: number;
    captionId: number;
    caption: string;
    frameTime: number;
    similarity: number;
  }> = [];

  for (const kf of keyframes) {
    const embedding = new Float32Array(
      kf.embedding.buffer,
      kf.embedding.byteOffset,
      kf.embedding.byteLength / 4
    );
    const similarity = cosineSimilarity(queryEmbedding, embedding);
    results.push({
      assetId: kf.asset_id,
      captionId: kf.caption_id,
      caption: kf.caption,
      frameTime: kf.frame_time,
      similarity,
    });
  }

  return results
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}

/**
 * Search keyframe captions by text (LIKE match)
 */
export function searchKeyframesByFTS(
  query: string,
  limit = 50
): Array<{
  assetId: number;
  captionId: number;
  caption: string;
  frameTime: number;
  score: number;
}> {
  const database = getDatabase();

  if (!query.trim()) {
    return [];
  }

  const likePattern = `%${query.trim()}%`;

  const rows = database
    .prepare(
      `
    SELECT
      c.asset_id,
      c.id AS caption_id,
      c.caption,
      c.frame_time
    FROM captions c
    WHERE c.frame_time > 0 AND c.caption LIKE ?
    ORDER BY c.frame_time
    LIMIT ?
  `
    )
    .all(likePattern, limit) as Array<{
    asset_id: number;
    caption_id: number;
    caption: string;
    frame_time: number;
  }>;

  return rows.map((r) => ({
    assetId: r.asset_id,
    captionId: r.caption_id,
    caption: r.caption,
    frameTime: r.frame_time,
    score: 1.0,
  }));
}

/**
 * Hybrid keyframe search: combine FTS and embedding matches, group by asset
 */
export function hybridKeyframeSearch(
  query: string,
  queryEmbedding?: Float32Array,
  limit = 20
): KeyframeSearchResult[] {
  const ftsMatches = searchKeyframesByFTS(query, limit * 3);
  const embeddingMatches = queryEmbedding
    ? searchKeyframesByEmbedding(queryEmbedding, limit * 3)
    : [];

  const assetMatches = new Map<
    number,
    {
      asset: Asset | undefined;
      matches: Array<{ captionId: number; caption: string; frameTime: number; score: number }>;
      totalScore: number;
    }
  >();

  for (const match of ftsMatches) {
    if (!assetMatches.has(match.assetId)) {
      assetMatches.set(match.assetId, {
        asset: getAssetById(match.assetId),
        matches: [],
        totalScore: 0,
      });
    }
    const entry = assetMatches.get(match.assetId)!;
    entry.matches.push({
      captionId: match.captionId,
      caption: match.caption,
      frameTime: match.frameTime,
      score: match.score * 0.6,
    });
    entry.totalScore += match.score * 0.6;
  }

  for (const match of embeddingMatches) {
    if (!assetMatches.has(match.assetId)) {
      assetMatches.set(match.assetId, {
        asset: getAssetById(match.assetId),
        matches: [],
        totalScore: 0,
      });
    }
    const entry = assetMatches.get(match.assetId)!;
    const existing = entry.matches.find((m) => m.captionId === match.captionId);
    if (existing) {
      existing.score += match.similarity * 0.4;
    } else {
      entry.matches.push({
        captionId: match.captionId,
        caption: match.caption,
        frameTime: match.frameTime,
        score: match.similarity * 0.4,
      });
    }
    entry.totalScore += match.similarity * 0.4;
  }

  for (const entry of assetMatches.values()) {
    entry.matches.sort((a, b) => b.score - a.score);
  }

  return Array.from(assetMatches.values())
    .filter((entry): entry is typeof entry & { asset: Asset } => entry.asset != null)
    .map((entry) => ({
      asset: entry.asset,
      matches: entry.matches,
      totalScore: entry.totalScore,
    }))
    .sort((a, b) => b.totalScore - a.totalScore)
    .slice(0, limit);
}

/**
 * Hybrid search combining FTS and vector similarity
 */
export function hybridSearch(
  query: string, 
  queryEmbedding?: Float32Array, 
  limit = 20
): SearchResult[] {
  const database = getDatabase();
  
  // Get FTS results
  const ftsResults = searchAssets(query, limit * 2);
  const ftsScores = new Map<number, number>();
  ftsResults.forEach((r, i) => {
    ftsScores.set(r.asset.id, 1 - (i / ftsResults.length)); // Normalize to 0-1
  });

  // Get vector results if embedding provided (combined + keyframe embeddings for richer recall)
  const vectorScores = new Map<number, number>();
  if (queryEmbedding) {
    const vectorResults = searchByEmbedding(queryEmbedding, limit * 2);
    vectorResults.forEach((r) => {
      vectorScores.set(r.assetId, r.similarity);
    });
    const keyframeRows = searchKeyframesByEmbedding(queryEmbedding, limit * 3);
    for (const r of keyframeRows) {
      const prev = vectorScores.get(r.assetId) ?? 0;
      vectorScores.set(r.assetId, Math.max(prev, r.similarity * 0.92));
    }
  }

  // Combine scores (weighted average)
  const allAssetIds = new Set([...ftsScores.keys(), ...vectorScores.keys()]);
  const combinedResults: Array<{ assetId: number; score: number }> = [];

  for (const assetId of allAssetIds) {
    const ftsScore = ftsScores.get(assetId) || 0;
    const vecScore = vectorScores.get(assetId) || 0;
    
    // Weight: 60% FTS, 40% vector (if available)
    const hasVector = queryEmbedding && vectorScores.has(assetId);
    const score = hasVector 
      ? (ftsScore * 0.6 + vecScore * 0.4)
      : ftsScore;
    
    combinedResults.push({ assetId, score });
  }

  // Sort and get top results
  combinedResults.sort((a, b) => b.score - a.score);
  
  return combinedResults.slice(0, limit).map(({ assetId, score }) => {
    const asset = getAssetById(assetId)!;
    const tags = getTagsForAsset(assetId);
    const captions = getCaptionsForAsset(assetId);
    return { asset, tags, captions, score };
  }).filter(r => r.asset);
}
