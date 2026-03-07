/**
 * VLM (Vision-Language Model) Service
 * Uses SmolVLM2 via Python backend service for image/video captioning
 */

import { spawn, ChildProcess } from 'child_process';
import path from 'node:path';
import { app } from 'electron';
import fs from 'node:fs';

// Python service configuration
function getPythonServicePath(): string {
  // In development, __dirname points to .vite/build/src/services
  // In production, it points to the app's resources
  
  // Try multiple possible locations
  const possiblePaths = [
    // Development: from source directory
    path.join(process.cwd(), 'python_service', 'smolvlm_service.py'),
    // Development: from .vite directory
    path.join(process.cwd(), '.vite', 'python_service', 'smolvlm_service.py'),
    // Development: from __dirname (if running from src/services)
    path.join(__dirname, '..', '..', 'python_service', 'smolvlm_service.py'),
    // Production: from resources
    app.isPackaged 
      ? path.join(process.resourcesPath, 'python_service', 'smolvlm_service.py')
      : null,
  ].filter(Boolean) as string[];

  // Find the first path that exists
  for (const servicePath of possiblePaths) {
    if (fs.existsSync(servicePath)) {
      console.log('[VLM Service] Found Python service at:', servicePath);
      return servicePath;
    }
  }

  // Default fallback
  const defaultPath = path.join(process.cwd(), 'python_service', 'smolvlm_service.py');
  console.warn('[VLM Service] Python service not found in expected locations, using:', defaultPath);
  return defaultPath;
}

const MODEL_PATH = 'HuggingFaceTB/SmolVLM2-256M-Video-Instruct';

// Python process management
let pythonProcess: ChildProcess | null = null;
let isInitializing = false;
let initPromise: Promise<void> | null = null;
let initError: Error | null = null;
let isReady = false;

/**
 * Find Python executable - check for uv virtual environment first
 */
function findPythonExecutable(): { exe: string; args: string[] } {
  const servicePath = getPythonServicePath();
  const serviceDir = path.dirname(servicePath);
  
  // Check for uv virtual environment (.venv in python_service directory)
  const venvPython = path.join(serviceDir, '.venv', 'bin', 'python');
  const venvPythonWin = path.join(serviceDir, '.venv', 'Scripts', 'python.exe');
  
  if (fs.existsSync(venvPython)) {
    console.log('[VLM Service] Found uv virtual environment, using:', venvPython);
    return { exe: venvPython, args: [] };
  }
  
  if (process.platform === 'win32' && fs.existsSync(venvPythonWin)) {
    console.log('[VLM Service] Found uv virtual environment, using:', venvPythonWin);
    return { exe: venvPythonWin, args: [] };
  }
  
  // Check for uv in PATH (use uv run if available)
  try {
    const { execSync } = require('child_process');
    execSync('uv --version', { stdio: 'ignore' });
    console.log('[VLM Service] Found uv, using uv run');
    return { exe: 'uv', args: ['run', 'python'] };
  } catch {
    // uv not found, use system Python
  }
  
  // Fallback to system Python
  const candidates = ['python3', 'python'];
  if (process.platform === 'win32') {
    candidates.push('py', 'python.exe', 'python3.exe');
  }
  console.log('[VLM Service] Using system Python:', candidates[0]);
  return { exe: candidates[0], args: [] };
}

/**
 * Initialize the Python SmolVLM2 service
 */
export async function initVLMService(): Promise<void> {
  if (isReady && pythonProcess && !pythonProcess.killed) {
    return;
  }

  if (initError) {
    throw initError;
  }

  if (isInitializing && initPromise) {
    return initPromise;
  }

  isInitializing = true;
  console.log('[VLM Service] Initializing SmolVLM2 Python service...');

  initPromise = (async () => {
    try {
      // Get Python executable (may include uv)
      const { exe: pythonExe, args: pythonArgs } = findPythonExecutable();
      const servicePath = getPythonServicePath();

      // Verify Python executable exists
      try {
        // Try to check if Python/uv is available
        const { execSync } = require('child_process');
        if (pythonExe === 'uv') {
          execSync('uv --version', { stdio: 'ignore' });
        } else {
          execSync(`${pythonExe} --version`, { stdio: 'ignore' });
        }
      } catch (error) {
        console.error('[VLM Service] Python/uv not found. Please install Python 3.10+ or uv.');
        throw new Error(`Python executable not found: ${pythonExe}. Please install Python 3.10+ or uv.`);
      }

      // Check if file exists
      if (!fs.existsSync(servicePath)) {
        const triedPaths = [
          path.join(process.cwd(), 'python_service', 'smolvlm_service.py'),
          path.join(process.cwd(), '.vite', 'python_service', 'smolvlm_service.py'),
          path.join(__dirname, '..', '..', 'python_service', 'smolvlm_service.py'),
        ];
        const errorMsg = 
          `Python service file not found: ${servicePath}\n` +
          `Please ensure python_service/smolvlm_service.py exists in the project root.\n` +
          `Current working directory: ${process.cwd()}\n` +
          `Tried paths: ${triedPaths.join(', ')}`;
        const error = new Error(errorMsg);
        console.error('[VLM Service]', error.message);
        throw error;
      }

      console.log('[VLM Service] Starting Python service:', servicePath);
      console.log('[VLM Service] Using Python executable:', pythonExe, pythonArgs.join(' '));

      // Spawn Python process
      // If using uv, the command is: uv run python smolvlm_service.py
      // Otherwise: python smolvlm_service.py
      const spawnArgs = pythonArgs.length > 0 
        ? [...pythonArgs, servicePath]
        : [servicePath];
      
      pythonProcess = spawn(pythonExe, spawnArgs, {
        stdio: ['pipe', 'pipe', 'pipe'], // stdin, stdout, stderr
        env: { ...process.env },
        cwd: path.dirname(servicePath), // Run from python_service directory
      });

      // Handle stderr (logs from Python)
      let stderrBuffer = '';
      pythonProcess.stderr?.on('data', (data) => {
        const message = data.toString();
        stderrBuffer += message;
        
        // Log important messages
        if (message.includes('[SmolVLM Service]')) {
          console.log(message.trim());
        } else if (message.includes('Error') || message.includes('ERROR') || message.includes('Failed')) {
          console.error('[Python]', message.trim());
        } else if (!message.includes('INFO:') && !message.includes('WARNING:') && message.trim()) {
          // Only log non-verbose messages
          console.error('[Python]', message.trim());
        }
      });

      // Set up response handler
      setupResponseHandler();

      // Handle process errors
      pythonProcess.on('error', (error: Error) => {
        console.error('[VLM Service] Python process error:', error);
        console.error('[VLM Service] Make sure Python is installed and accessible:', pythonExe);
        console.error('[VLM Service] Python service path:', servicePath);
        initError = error;
        isReady = false;
        isInitializing = false;
        // Don't throw - let the service handle it gracefully
      });

      pythonProcess.on('exit', (code, signal) => {
        if (code !== null && code !== 0) {
          console.error(`[VLM Service] Python process exited with code ${code}, signal ${signal}`);
          if (stderrBuffer) {
            console.error('[VLM Service] Python stderr output:', stderrBuffer);
          }
          // Set error so we don't keep retrying
          initError = new Error(`Python service exited with code ${code}. Check Python dependencies and model loading.`);
          isReady = false;
        } else {
          console.warn(`[VLM Service] Python process exited with code ${code}, signal ${signal}`);
        }
        isReady = false;
        pythonProcess = null;
        isInitializing = false;
      });

      // Wait for the service to signal it's ready (it prints a JSON status message)
      // Give it up to 60 seconds to load the model
      let readySignalReceived = false;
      const readyTimeout = setTimeout(() => {
        if (!readySignalReceived) {
          console.warn('[VLM Service] Python service did not signal ready within 60s, continuing anyway');
          isReady = true;
        }
      }, 60000);

      // Listen for ready signal from Python service
      const readyHandler = (data: Buffer) => {
        const message = data.toString();
        try {
          const status = JSON.parse(message);
          if (status.status === 'ready' || status.success === true) {
            readySignalReceived = true;
            clearTimeout(readyTimeout);
            isReady = true;
            console.log('[VLM Service] SmolVLM2 Python service initialized successfully on', status.device || 'CPU');
            pythonProcess?.stdout?.removeListener('data', readyHandler);
          } else if (status.error) {
            readySignalReceived = true;
            clearTimeout(readyTimeout);
            console.error('[VLM Service] Python service initialization error:', status.error);
            pythonProcess?.stdout?.removeListener('data', readyHandler);
            throw new Error(status.error);
          }
        } catch (e) {
          // Not JSON, ignore (might be stderr output)
        }
      };

      pythonProcess.stdout?.on('data', readyHandler);

      // Wait for initialization (check every 2 seconds if process is still alive)
      for (let i = 0; i < 30; i++) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        // Check if process died
        if (!pythonProcess || pythonProcess.killed) {
          const hint =
            stderrBuffer?.includes('torch') || stderrBuffer?.includes('PyTorch')
              ? 'PyTorch not installed. Run: pip install -r requirements.txt'
              : 'Python service exited. Check python_service logs.';
          console.warn('[VLM Service]', hint);
          initError = new Error(hint);
          isInitializing = false;
          throw initError;
        }
        
        // If we got ready signal, break
        if (readySignalReceived) {
          break;
        }
      }

      // If still not ready and process is alive, try sending init command as fallback
      if (!isReady && pythonProcess && !pythonProcess.killed) {
        try {
          const response = await sendCommand({ command: 'init', model_path: MODEL_PATH });
          if (response.error) {
            throw new Error(response.error);
          }
          isReady = true;
          console.log('[VLM Service] SmolVLM2 Python service initialized successfully on', response.device || 'CPU');
        } catch (error) {
          console.error('[VLM Service] Init command failed:', error);
          // Check if process is still alive
          if (!pythonProcess || pythonProcess.killed) {
            throw new Error('Python service process died during initialization');
          }
          // Don't throw - let it try to work anyway, but log the error
          isReady = true;
          console.warn('[VLM Service] Continuing with service initialization, may fail on first request');
        }
      } else if (!isReady) {
        throw new Error('Python service failed to initialize - process exited');
      }
    } catch (error) {
      initError = error instanceof Error ? error : new Error(String(error));
      if (!initError.message.includes('pip install')) {
        console.warn('[VLM Service]', initError.message);
      }
      throw error;
    } finally {
      isInitializing = false;
    }
  })();

  return initPromise;
}

// Response queue for handling multiple concurrent requests
const responseQueue: Map<string, {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout | null;
}> = new Map();
let requestIdCounter = 0;

/**
 * Send a command to the Python service and get response
 */
async function sendCommand(request: {
  command: string;
  image_path?: string;
  context_prompt?: string | null;
  model_path?: string;
}): Promise<any> {
  if (!pythonProcess || pythonProcess.killed) {
    throw new Error('Python service not running. Call initVLMService() first.');
  }

  return new Promise((resolve, reject) => {
    const requestId = `req_${requestIdCounter++}`;
    const requestJson = JSON.stringify(request) + '\n';
    
    // No timeout - model inference can take a long time, especially on first run
    // The process will handle errors if Python service dies

    // Store resolve/reject handlers (timeout is optional, set to null)
    responseQueue.set(requestId, { resolve, reject, timeout: null as any });

    // Send request
    pythonProcess?.stdin?.write(requestJson, (error) => {
      if (error) {
        responseQueue.delete(requestId);
        if (responseQueue.get(requestId)?.timeout) {
          clearTimeout(responseQueue.get(requestId)!.timeout!);
        }
        reject(error);
      }
    });
  });
}

/**
 * Handle responses from Python service
 */
function setupResponseHandler(): void {
  if (!pythonProcess) return;

  let buffer = '';
  
  pythonProcess.stdout?.on('data', (data: Buffer) => {
    buffer += data.toString();
    const lines = buffer.split('\n');
    
    // Keep last incomplete line in buffer
    buffer = lines.pop() || '';
    
    // Process complete lines
    for (const line of lines) {
      if (!line.trim()) continue;
      
      try {
        const response = JSON.parse(line);
        
        // Find the first waiting request (FIFO)
        const firstRequest = responseQueue.keys().next().value;
        if (firstRequest) {
          const { resolve, reject, timeout } = responseQueue.get(firstRequest)!;
          responseQueue.delete(firstRequest);
          if (timeout) {
            clearTimeout(timeout);
          }
          
          if (response.error) {
            reject(new Error(response.error));
          } else {
            resolve(response);
          }
        }
      } catch (e) {
        // Not valid JSON, skip
        console.warn('[VLM Service] Invalid JSON from Python service:', line);
      }
    }
  });
}

/**
 * Generate a caption for an image using SmolVLM2 Python service
 */
export async function generateImageCaption(
  imagePath: string,
  contextPrompt?: string | null
): Promise<{
  caption: string;
  tags: string[];
}> {
  await initVLMService();

  console.log('[VLM Service] Generating caption for:', imagePath);
  if (contextPrompt) {
    console.log('[VLM Service] Using context prompt:', contextPrompt);
  }

  try {
    const response = await sendCommand({
      command: 'caption',
      image_path: imagePath,
      context_prompt: contextPrompt || undefined,
    }) as { caption: string; success: boolean; error?: string };

    if (!response.success || response.error) {
      throw new Error(response.error || 'Caption generation failed');
    }

    const caption = response.caption;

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
  keyframePaths: string[],
  contextPrompt?: string | null
): Promise<Array<{ frameIndex: number; caption: string; tags: string[] }>> {
  const results: Array<{ frameIndex: number; caption: string; tags: string[] }> = [];

  for (let i = 0; i < keyframePaths.length; i++) {
    try {
      const { caption, tags } = await generateImageCaption(keyframePaths[i], contextPrompt);
      results.push({ frameIndex: i, caption, tags });
    } catch (error) {
      console.error(`[VLM Service] Failed to caption keyframe ${i}:`, error);
      results.push({ frameIndex: i, caption: '', tags: [] });
    }
  }

  return results;
}

/**
 * Extract meaningful tags from a caption using semantic analysis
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

  // Common action verbs (actions are important tags)
  const actionVerbs = new Set([
    'running', 'walking', 'jumping', 'flying', 'sitting', 'standing', 'lying',
    'talking', 'speaking', 'yelling', 'crying', 'laughing', 'smiling',
    'fighting', 'attacking', 'defending', 'dodging', 'blocking',
    'driving', 'riding', 'moving', 'traveling',
    'eating', 'drinking', 'cooking', 'preparing',
    'reading', 'writing', 'drawing', 'painting',
    'looking', 'watching', 'staring', 'observing',
    'holding', 'carrying', 'throwing', 'catching',
    'wearing', 'dressing', 'removing',
  ]);

  // Common descriptors (adjectives - visual elements)
  const descriptors = new Set([
    'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'brown', 'black', 'white', 'gray', 'grey',
    'large', 'small', 'big', 'tiny', 'huge', 'massive',
    'bright', 'dark', 'light', 'dim',
    'young', 'old', 'ancient', 'modern',
    'beautiful', 'ugly', 'pretty', 'cute', 'handsome',
    'angry', 'happy', 'sad', 'excited', 'calm', 'serious',
  ]);

  // Extract all words
  const words = caption
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2);

  // Categorize words
  const entities: string[] = []; // Named entities (capitalized, multi-word)
  const actions: string[] = [];
  const visualDescriptors: string[] = [];
  const otherTags: string[] = [];

  // Extract multi-word phrases (potential named entities)
  const phrasePattern = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)/g;
  const matches = caption.match(phrasePattern);
  if (matches) {
    entities.push(...matches.map(m => m.toLowerCase().trim()));
  }

  // Process words individually
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    
    if (stopWords.has(word)) continue;

    // Check for actions (verbs)
    if (actionVerbs.has(word) || word.endsWith('ing')) {
      // Extract base verb (remove 'ing')
      const baseVerb = word.endsWith('ing') && word.length > 4 
        ? word.slice(0, -3) 
        : word;
      if (baseVerb.length > 2 && !stopWords.has(baseVerb)) {
        actions.push(baseVerb);
      }
      actions.push(word);
    }
    // Check for descriptors (adjectives)
    else if (descriptors.has(word) || word.endsWith('ly') || word.endsWith('ful') || word.endsWith('less')) {
      visualDescriptors.push(word);
    }
    // Check if it's a capitalized word (potential entity)
    else if (word.length > 3 && /^[A-Z]/.test(caption.split(/\s+/)[i] || '')) {
      entities.push(word);
    }
    // Other meaningful words
    else {
      otherTags.push(word);
    }
  }

  // Combine and prioritize: entities > actions > descriptors > other tags
  const allTags = [
    ...new Set(entities),
    ...new Set(actions),
    ...new Set(visualDescriptors),
    ...new Set(otherTags)
  ];

  // Limit to top 15 tags (increased from 10 for better coverage)
  return allTags.slice(0, 15);
}

/**
 * Combine multiple captions into a coherent summary with aggregated tags
 */
export function combineVideoCaptions(
  captions: Array<{ caption: string; tags: string[] }>
): { summary: string; tags: string[] } {
  if (captions.length === 0) {
    return { summary: '', tags: [] };
  }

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

  // Extract unique, non-empty captions
  const validCaptions = captions
    .map(c => c.caption.trim())
    .filter(c => c.length > 0);
  
  if (validCaptions.length === 0) {
    return { summary: '', tags: sortedTags };
  }

  // Group similar captions by extracting key phrases
  const captionGroups: string[][] = [];
  const processed = new Set<number>();

  for (let i = 0; i < validCaptions.length; i++) {
    if (processed.has(i)) continue;

    const group: string[] = [validCaptions[i]];
    processed.add(i);

    // Find similar captions (containing shared key words)
    const words = validCaptions[i].toLowerCase().split(/\s+/).filter(w => w.length > 3);
    
    for (let j = i + 1; j < validCaptions.length; j++) {
      if (processed.has(j)) continue;
      
      const otherWords = validCaptions[j].toLowerCase().split(/\s+/).filter(w => w.length > 3);
      const commonWords = words.filter(w => otherWords.includes(w));
      
      // If captions share significant words, group them
      if (commonWords.length >= 2 || (commonWords.length === 1 && words.length <= 5)) {
        group.push(validCaptions[j]);
        processed.add(j);
      }
    }
    
    captionGroups.push(group);
  }

  // Extract recurring elements (characters, settings, actions)
  const recurringElements: string[] = [];
  const wordFrequency = new Map<string, number>();
  
  for (const caption of validCaptions) {
    const words = caption.toLowerCase().split(/\s+/).filter(w => w.length > 4);
    for (const word of words) {
      wordFrequency.set(word, (wordFrequency.get(word) || 0) + 1);
    }
  }

  // Get recurring words (appearing in multiple captions)
  for (const [word, count] of wordFrequency.entries()) {
    if (count >= Math.max(2, Math.floor(validCaptions.length * 0.3))) {
      recurringElements.push(word);
    }
  }

  // Build summary
  const summaryParts: string[] = [];

  // 1. Start with the most representative caption from the largest group
  if (captionGroups.length > 0) {
    captionGroups.sort((a, b) => b.length - a.length);
    const primaryGroup = captionGroups[0];
    
    // Choose the most descriptive caption (longest) from the primary group
    const primaryCaption = primaryGroup.reduce((longest, current) => 
      current.length > longest.length ? current : longest
    );
    
    summaryParts.push(primaryCaption);
  }

  // 2. Add unique elements from other significant groups
  for (let i = 1; i < Math.min(3, captionGroups.length); i++) {
    const group = captionGroups[i];
    if (group.length > 1) {
      // Use the most unique caption from this group
      const uniqueCaption = group.find(cap => {
        const words = cap.toLowerCase().split(/\s+/);
        return words.some(w => !recurringElements.includes(w));
      }) || group[0];
      
      summaryParts.push(uniqueCaption);
    }
  }

  // 3. If we have recurring elements, create a context-aware summary
  if (recurringElements.length > 0 && summaryParts.length > 0) {
    const contextWords = recurringElements.slice(0, 5).join(', ');
    // Prepend context if the summary doesn't already mention these elements
    const summaryText = summaryParts.join('. ');
    const hasContext = recurringElements.some(elem => 
      summaryText.toLowerCase().includes(elem)
    );
    
    if (!hasContext && recurringElements.length <= 3) {
      summaryParts.unshift(`Features ${contextWords}`);
    }
  }

  // Create final summary
  let summary = summaryParts.join('. ');
  
  // Clean up: remove redundant phrases, fix punctuation
  summary = summary
    .replace(/\.\s*\./g, '.') // Remove double periods
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();

  // If summary is too long, truncate intelligently
  if (summary.length > 300) {
    const sentences = summary.split(/\.\s+/);
    summary = sentences.slice(0, 3).join('. ') + '.';
  }

  // If only one caption, use it directly
  if (validCaptions.length === 1) {
    summary = validCaptions[0];
  }

  return { summary, tags: sortedTags };
}

/**
 * Check if the VLM service is ready
 */
export function isVLMReady(): boolean {
  return isReady && pythonProcess !== null && !pythonProcess.killed;
}

/**
 * Get initialization status
 */
export function getVLMStatus(): { ready: boolean; initializing: boolean; error: string | null } {
  return {
    ready: isReady && pythonProcess !== null && !pythonProcess.killed,
    initializing: isInitializing,
    error: initError?.message || null,
  };
}

/**
 * Shutdown the Python service
 */
export function shutdownVLMService(): void {
  if (pythonProcess && !pythonProcess.killed) {
    pythonProcess.kill();
    pythonProcess = null;
    isReady = false;
    console.log('[VLM Service] Python service shutdown');
  }
}
