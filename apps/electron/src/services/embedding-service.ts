/**
 * Embedding Service
 * Uses Transformers.js to generate text embeddings for semantic search
 * 
 * Note: Uses dynamic imports to avoid loading sharp at startup
 */

// Model configuration - using all-MiniLM-L6-v2 for efficient embeddings
const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let embeddingPipeline: any = null;
let isInitializing = false;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let initPromise: Promise<any> | null = null;
let initError: Error | null = null;

/**
 * Initialize the embedding pipeline (lazy load)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function initEmbeddingService(): Promise<any> {
  if (embeddingPipeline) {
    return embeddingPipeline;
  }

  if (initError) {
    throw initError;
  }

  if (isInitializing && initPromise) {
    return initPromise;
  }

  isInitializing = true;
  console.log('[Embedding Service] Initializing embedding model...');

  initPromise = (async () => {
    try {
      const { pipeline, env } = await import('@xenova/transformers');
      
      env.cacheDir = './.cache/models';
      env.allowLocalModels = true;
      
      embeddingPipeline = await pipeline('feature-extraction', EMBEDDING_MODEL, {
        quantized: true,
      });
      console.log('[Embedding Service] Model loaded successfully');
      return embeddingPipeline;
    } catch (error) {
      console.error('[Embedding Service] Failed to load model:', error);
      initError = error instanceof Error ? error : new Error(String(error));
      throw error;
    } finally {
      isInitializing = false;
    }
  })();

  return initPromise;
}

/**
 * Generate embedding for a text
 */
export async function generateEmbedding(text: string): Promise<Float32Array> {
  const pipe = await initEmbeddingService();

  if (!text || text.trim().length === 0) {
    throw new Error('Cannot generate embedding for empty text');
  }

  console.log('[Embedding Service] Generating embedding for text of length:', text.length);

  try {
    const result = await pipe(text, {
      pooling: 'mean',
      normalize: true,
    });

    // Extract the embedding from the result
    const embedding = result.data as Float32Array;

    console.log('[Embedding Service] Generated embedding of dimension:', embedding.length);

    return embedding;
  } catch (error) {
    console.error('[Embedding Service] Embedding generation failed:', error);
    throw error;
  }
}
