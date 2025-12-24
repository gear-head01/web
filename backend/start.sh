#!/bin/bash
# Startup script for Raspberry Pi

echo "Starting Website Traffic Simulator..."
echo "Raspberry Pi Optimization Enabled"

# Activate virtual environment if exists
if [ -d "venv" ]; then
    source venv/bin/activate
fi

# Set environment variables for Raspberry Pi optimization
export PYTHONUNBUFFERED=1
export UVICORN_WORKERS=1  # Single worker for Pi
export UVICORN_LOG_LEVEL=info

# Increase file descriptor limits for Pi
ulimit -n 65536

# Start the application
python3 main.py