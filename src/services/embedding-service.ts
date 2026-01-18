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

/**
 * Generate embeddings for multiple texts (batch processing)
 */
export async function generateEmbeddings(texts: string[]): Promise<Float32Array[]> {
  const results: Float32Array[] = [];

  for (const text of texts) {
    if (text && text.trim().length > 0) {
      try {
        const embedding = await generateEmbedding(text);
        results.push(embedding);
      } catch (error) {
        console.error('[Embedding Service] Failed to embed text:', error);
        // Return zero vector for failed embeddings
        results.push(new Float32Array(384)); // MiniLM dimension
      }
    } else {
      results.push(new Float32Array(384));
    }
  }

  return results;
}

/**
 * Generate a combined embedding for caption and transcript
 */
export async function generateCombinedEmbedding(
  caption: string,
  transcript?: string
): Promise<Float32Array> {
  // Combine caption and transcript with weighting
  let combinedText = caption;

  if (transcript && transcript.trim().length > 0) {
    // Limit transcript to first 500 chars to avoid overwhelming the caption
    const truncatedTranscript = transcript.slice(0, 500);
    combinedText = `${caption} ${truncatedTranscript}`;
  }

  if (!combinedText || combinedText.trim().length === 0) {
    // Return zero vector if no text
    return new Float32Array(384);
  }

  return generateEmbedding(combinedText);
}

/**
 * Compute cosine similarity between two embeddings
 */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) {
    throw new Error('Embeddings must have the same dimension');
  }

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
 * Find most similar embeddings
 */
export function findMostSimilar(
  queryEmbedding: Float32Array,
  embeddings: Array<{ id: number; embedding: Float32Array }>,
  topK = 10
): Array<{ id: number; similarity: number }> {
  const results = embeddings.map(({ id, embedding }) => ({
    id,
    similarity: cosineSimilarity(queryEmbedding, embedding),
  }));

  return results
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);
}

/**
 * Check if the embedding service is ready
 */
export function isEmbeddingReady(): boolean {
  return embeddingPipeline !== null;
}

/**
 * Get initialization status
 */
export function getEmbeddingStatus(): { ready: boolean; initializing: boolean; error: string | null } {
  return {
    ready: embeddingPipeline !== null,
    initializing: isInitializing,
    error: initError?.message || null,
  };
}

/**
 * Get embedding dimension
 */
export function getEmbeddingDimension(): number {
  return 384; // MiniLM-L6-v2 dimension
}
