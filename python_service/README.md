# SmolVLM2 Python Service

This Python service provides image captioning using SmolVLM2 model, which is not available in Transformers.js.

## Setup

1. Install Python dependencies:
```bash
cd python_service
pip install -r requirements.txt
```

**Important:** SmolVLM2 requires a specific version of transformers from GitHub. The requirements.txt will install it automatically.

Or with conda:
```bash
conda create -n smolvlm python=3.10
conda activate smolvlm
pip install -r requirements.txt
```

**Note:** If you encounter import errors for `SmolVLMProcessor`, make sure you've installed the correct transformers version:
```bash
pip install git+https://github.com/huggingface/transformers@v4.49.0-SmolVLM-2
```

## Usage

The service runs as a subprocess and communicates via stdin/stdout with JSON messages.

The Node.js/Electron app will automatically start this service when needed.

## Manual Testing

You can test the service manually:

```bash
python smolvlm_service.py
```

Then send JSON commands via stdin:
```json
{"command": "init", "model_path": "HuggingFaceTB/SmolVLM2-256M-Video-Instruct"}
{"command": "caption", "image_path": "/home/bluequbit/Downloads/view-urban-dark-city-with-fog.jpg", "context_prompt": "anime episode"}
```

## Model

The service uses `HuggingFaceTB/SmolVLM2-256M-Video-Instruct` by default, which supports:
- Image captioning with context prompts
- Instruction following
- Better understanding of anime/video content

## Requirements

- Python 3.10+
- CUDA (optional, for GPU acceleration)
- At least 2GB RAM for the 256M model
