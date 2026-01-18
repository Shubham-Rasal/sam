/**
 * VLM (Vision-Language Model) Service
 * Uses Transformers.js to run local image/video captioning with Florence-2 or similar models
 * 
 * Note: Uses dynamic imports to avoid loading sharp at startup
 */

// Model configuration - using a smaller model for better performance
const CAPTIONING_MODEL = 'Xenova/vit-gpt2-image-captioning';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let captionPipeline: any = null;
let isInitializing = false;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let initPromise: Promise<any> | null = null;
let initError: Error | null = null;

/**
 * Initialize the captioning pipeline (lazy load transformers.js)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function initVLMService(): Promise<any> {
  if (captionPipeline) {
    return captionPipeline;
  }

  if (initError) {
    throw initError;
  }

  if (isInitializing && initPromise) {
    return initPromise;
  }

  isInitializing = true;
  console.log('[VLM Service] Initializing captioning model...');

  initPromise = (async () => {
    try {
      // Dynamic import to avoid loading sharp at startup
      const { pipeline, env } = await import('@xenova/transformers');
      
      // Configure Transformers.js
      env.cacheDir = './.cache/models';
      env.allowLocalModels = true;
      
      captionPipeline = await pipeline('image-to-text', CAPTIONING_MODEL, {
        quantized: true,
      });
      console.log('[VLM Service] Model loaded successfully');
      return captionPipeline;
    } catch (error) {
      console.error('[VLM Service] Failed to load model:', error);
      initError = error instanceof Error ? error : new Error(String(error));
      throw error;
    } finally {
      isInitializing = false;
    }
  })();

  return initPromise;
}

/**
 * Generate a caption for an image
 */
export async function generateImageCaption(imagePath: string): Promise<{
  caption: string;
  tags: string[];
}> {
  const pipe = await initVLMService();

  console.log('[VLM Service] Generating caption for:', imagePath);

  try {
    // Generate caption
    const result = await pipe(imagePath, {
      max_new_tokens: 50,
      num_beams: 3,
    });

    const caption = Array.isArray(result) 
      ? (result[0] as { generated_text: string }).generated_text 
      : (result as { generated_text: string }).generated_text;

    // Extract tags from caption
    const tags = extractTagsFromCaption(caption);

    console.log('[VLM Service] Generated caption:', caption);
    console.log('[VLM Service] Extracted tags:', tags);

    return { caption, tags };
  } catch (error) {
    console.error('[VLM Service] Caption generation failed:', error);
    throw error;
  }
}

/**
 * Generate captions for video keyframes
 */
export async function generateVideoKeyframeCaptions(
  keyframePaths: string[]
): Promise<Array<{ frameIndex: number; caption: string; tags: string[] }>> {
  const results: Array<{ frameIndex: number; caption: string; tags: string[] }> = [];

  for (let i = 0; i < keyframePaths.length; i++) {
    try {
      const { caption, tags } = await generateImageCaption(keyframePaths[i]);
      results.push({ frameIndex: i, caption, tags });
    } catch (error) {
      console.error(`[VLM Service] Failed to caption keyframe ${i}:`, error);
      results.push({ frameIndex: i, caption: '', tags: [] });
    }
  }

  return results;
}

/**
 * Extract meaningful tags from a caption
 */
function extractTagsFromCaption(caption: string): string[] {
  // Common words to filter out
  const stopWords = new Set([
    'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
    'may', 'might', 'must', 'shall', 'can', 'need', 'dare', 'ought', 'used',
    'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'as', 'into',
    'through', 'during', 'before', 'after', 'above', 'below', 'between',
    'and', 'but', 'or', 'nor', 'so', 'yet', 'both', 'either', 'neither',
    'not', 'only', 'same', 'than', 'too', 'very', 'just', 'also',
    'this', 'that', 'these', 'those', 'it', 'its', 'there', 'here',
    'what', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how',
    'all', 'each', 'every', 'some', 'any', 'no', 'one', 'two', 'other',
    'image', 'picture', 'photo', 'photograph', 'showing', 'shows', 'seen',
  ]);

  // Extract words, filter stop words, and get unique tags
  const words = caption
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word));

  // Get unique tags
  const uniqueTags = [...new Set(words)];

  // Limit to top 10 tags
  return uniqueTags.slice(0, 10);
}

/**
 * Combine multiple captions into a summary with aggregated tags
 */
export function combineVideoCaptions(
  captions: Array<{ caption: string; tags: string[] }>
): { summary: string; tags: string[] } {
  // Count tag occurrences
  const tagCounts = new Map<string, number>();
  for (const { tags } of captions) {
    for (const tag of tags) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }

  // Get most common tags (appearing in at least 20% of frames or top 15)
  const threshold = Math.max(1, Math.floor(captions.length * 0.2));
  const sortedTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([, count]) => count >= threshold)
    .slice(0, 15)
    .map(([tag]) => tag);

  // Create a summary from unique captions
  const uniqueCaptions = [...new Set(captions.map(c => c.caption).filter(c => c))];
  const summary = uniqueCaptions.slice(0, 5).join('. ');

  return { summary, tags: sortedTags };
}

/**
 * Check if the VLM service is ready
 */
export function isVLMReady(): boolean {
  return captionPipeline !== null;
}

/**
 * Get initialization status
 */
export function getVLMStatus(): { ready: boolean; initializing: boolean; error: string | null } {
  return {
    ready: captionPipeline !== null,
    initializing: isInitializing,
    error: initError?.message || null,
  };
}
