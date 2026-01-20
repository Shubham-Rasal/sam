#!/usr/bin/env python3
"""
SmolVLM2 Service for Image/Video Captioning
Runs as a standalone service that can be called from Node.js/Electron
"""

import sys
import json
import base64
from pathlib import Path
from typing import Optional, Dict, Any

try:
    from transformers import AutoProcessor, AutoModelForImageTextToText
    import torch
    from PIL import Image
    import io
except ImportError as e:
    print(f"Error: Missing required package: {e}", file=sys.stderr)
    print("Please install: pip install -r requirements.txt", file=sys.stderr)
    print("Or manually: pip install git+https://github.com/huggingface/transformers@v4.49.0-SmolVLM-2 torch pillow accelerate", file=sys.stderr)
    sys.exit(1)

# Global model and processor
model = None
processor = None
device = "cuda" if torch.cuda.is_available() else "cpu"

def load_model(model_path: str = "HuggingFaceTB/SmolVLM2-256M-Video-Instruct"):
    """Load the SmolVLM2 model"""
    global model, processor
    
    if model is not None and processor is not None:
        return
    
    print(f"[SmolVLM Service] Loading model: {model_path} on {device}", file=sys.stderr)
    
    try:
        # Check transformers version
        import transformers
        transformers_version = transformers.__version__
        print(f"[SmolVLM Service] Transformers version: {transformers_version}", file=sys.stderr)
        
        # Load processor and model
        processor = AutoProcessor.from_pretrained(model_path, trust_remote_code=True)
        model = AutoModelForImageTextToText.from_pretrained(
            model_path,
            torch_dtype=torch.bfloat16 if device == "cuda" else torch.float32,
            device_map="auto" if device == "cuda" else None,
            trust_remote_code=True,
        )
        
        if device == "cpu":
            model = model.to(device)
        
        model.eval()
        print(f"[SmolVLM Service] Model loaded successfully on {device}", file=sys.stderr)
    except Exception as e:
        error_msg = str(e)
        print(f"[SmolVLM Service] Error loading model: {error_msg}", file=sys.stderr)
        
        # Provide helpful error message
        if "SmolVLMProcessor" in error_msg or "smolvlm" in error_msg.lower():
            print("[SmolVLM Service] ERROR: SmolVLM2 requires a specific transformers version.", file=sys.stderr)
            print("[SmolVLM Service] Please install: pip install git+https://github.com/huggingface/transformers@v4.49.0-SmolVLM-2", file=sys.stderr)
        
        raise

def generate_caption(image_path: str, prompt: Optional[str] = None) -> str:
    """Generate a caption for an image using SmolVLM2"""
    global model, processor
    
    if model is None or processor is None:
        load_model()
    
    try:
        # Load image
        image = Image.open(image_path).convert("RGB")
        
        # Format prompt for SmolVLM2
        if prompt:
            text_prompt = f"Describe this image in the context of: {prompt}. Focus on elements relevant to this context."
        else:
            text_prompt = "Describe this image in detail, including any characters, actions, objects, and scene context."
        
        # Prepare messages in SmolVLM2 format
        # Note: For local images, we use "path" instead of "url"
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "image", "path": image_path},
                    {"type": "text", "text": text_prompt},
                ],
            }
        ]
        
        # Apply chat template (SmolVLM2 requires this format)
        inputs = processor.apply_chat_template(
            messages,
            add_generation_prompt=True,
            tokenize=True,
            return_dict=True,
            return_tensors="pt",
        )
        
        # Move inputs to device
        inputs = {k: v.to(device) if isinstance(v, torch.Tensor) else v for k, v in inputs.items()}
        
        # Generate
        with torch.no_grad():
            generated_ids = model.generate(
                **inputs,
                max_new_tokens=150,
                num_beams=3,
                do_sample=False,
            )
        
        # Decode
        generated_text = processor.batch_decode(
            generated_ids, 
            skip_special_tokens=True, 
            clean_up_tokenization_spaces=False
        )[0]
        
        # Extract just the generated text (remove prompt if present)
        # The output might include the prompt, so try to extract just the response
        if "assistant" in generated_text.lower():
            # Split on assistant marker if present
            parts = generated_text.split("assistant", 1)
            if len(parts) > 1:
                generated_text = parts[-1].strip()
        elif prompt and prompt.lower() in generated_text.lower():
            # Try to extract only the description part
            parts = generated_text.split(":", 1)
            if len(parts) > 1:
                generated_text = parts[-1].strip()
        
        return generated_text.strip()
        
    except Exception as e:
        print(f"[SmolVLM Service] Error generating caption: {e}", file=sys.stderr)
        import traceback
        print(f"[SmolVLM Service] Traceback: {traceback.format_exc()}", file=sys.stderr)
        raise

def process_request(request: Dict[str, Any]) -> Dict[str, Any]:
    """Process a single request"""
    try:
        command = request.get("command")
        
        if command == "caption":
            image_path = request.get("image_path")
            context_prompt = request.get("context_prompt")
            
            if not image_path:
                return {"error": "Missing image_path"}
            
            caption = generate_caption(image_path, context_prompt)
            return {"caption": caption, "success": True}
        
        elif command == "init":
            model_path = request.get("model_path", "HuggingFaceTB/SmolVLM2-256M-Video-Instruct")
            load_model(model_path)
            return {"success": True, "device": device}
        
        else:
            return {"error": f"Unknown command: {command}"}
            
    except Exception as e:
        return {"error": str(e), "success": False}

def main():
    """Main entry point - reads JSON from stdin, writes JSON to stdout"""
    # Initialize model on startup
    try:
        load_model()
        # Signal that initialization is complete
        print(json.dumps({"status": "ready", "device": device}), flush=True)
    except Exception as e:
        error_msg = f"Failed to initialize model: {e}"
        print(error_msg, file=sys.stderr)
        print(json.dumps({"error": error_msg, "success": False}), flush=True)
        # Don't exit immediately - let the parent process handle it
        # But mark as failed so requests will fail gracefully
        sys.exit(1)
    
    # Process requests from stdin
    print("[SmolVLM Service] Ready to process requests", file=sys.stderr)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        
        try:
            request = json.loads(line)
            response = process_request(request)
            print(json.dumps(response), flush=True)
        except json.JSONDecodeError as e:
            print(json.dumps({"error": f"Invalid JSON: {e}", "success": False}), flush=True)
        except Exception as e:
            print(json.dumps({"error": str(e), "success": False}), flush=True)

if __name__ == "__main__":
    main()
