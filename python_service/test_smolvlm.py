#!/usr/bin/env python3
"""Test script to verify SmolVLM2 support"""

import sys

try:
    from transformers import AutoProcessor
    print("✓ AutoProcessor imported successfully")
    
    print("\nTesting SmolVLM2 processor loading...")
    try:
        processor = AutoProcessor.from_pretrained(
            'HuggingFaceTB/SmolVLM2-256M-Video-Instruct',
            trust_remote_code=True
        )
        print("✓ SmolVLM2 processor loaded successfully!")
        print(f"Processor type: {type(processor).__name__}")
        sys.exit(0)
    except Exception as e:
        print(f"✗ Error loading SmolVLM2 processor: {e}")
        sys.exit(1)
        
except ImportError as e:
    print(f"✗ Error importing transformers: {e}")
    sys.exit(1)
