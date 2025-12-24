#!/bin/bash
echo "📦 Installing Website Traffic Simulator on Raspberry Pi"

# Update system
echo "🔄 Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Install Python and dependencies
echo "🐍 Installing Python and dependencies..."
sudo apt install -y python3 python3-pip python3-venv python3-dev
sudo apt install -y nginx redis-server

# Create project directory
echo "📁 Creating project structure..."
mkdir -p ~/traffic-simulator/{backend,frontend}
cd ~/traffic-simulator

# Setup backend
echo "🔧 Setting up backend..."
cd backend
python3 -m venv venv
source venv/bin/activate

# Install Python packages
pip install --upgrade pip
pip install fastapi uvicorn aiohttp fake-useragent apscheduler pyyaml pydantic websockets

# Create configuration files
cat > config.yaml << 'EOF'
websites:
  - name: "Your Test Site"
    url: "https://your-website.com"
    target_views_per_day: 100
    target_unique_ratio: 0.3
    min_delay: 5
    max_delay: 15
    enabled: true
    pages:
      - "/"
      - "/about"
      - "/contact"
EOF

# Make startup script executable
chmod +x start.sh

# Setup frontend
echo "🎨 Setting up frontend..."
cd ../frontend

# Create simple HTTP server for frontend
cat > serve.py << 'EOF'
#!/usr/bin/env python3
import http.server
import socketserver
import os

PORT = 8080
DIRECTORY = "."

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

with socketserver.TCPServer(("", PORT), Handler) as httpd:
    print(f"Serving at http://0.0.0.0:{PORT}")
    httpd.serve_forever()
EOF

chmod +x serve.py

# Create systemd service for backend
echo "⚙️ Creating systemd service..."
sudo tee /etc/systemd/system/traffic-simulator.service << EOF
[Unit]
Description=Website Traffic Simulator Backend
After=network.target

[Service]
Type=simple
User=$USER
WorkingDirectory=/home/$USER/traffic-simulator/backend
Environment="PATH=/home/$USER/traffic-simulator/backend/venv/bin"
ExecStart=/home/$USER/traffic-simulator/backend/venv/bin/python3 main.py
Restart=always
RestartSec=5
StandardOutput=syslog
StandardError=syslog
SyslogIdentifier=traffic-simulator

# Security hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/home/$USER/traffic-simulator/backend

[Install]
WantedBy=multi-user.target
EOF

# Create systemd service for frontend
sudo tee /etc/systemd/system/traffic-simulator-ui.service << EOF
[Unit]
Description=Website Traffic Simulator Frontend
After=network.target traffic-simulator.service

[Service]
Type=simple
User=$USER
WorkingDirectory=/home/$USER/traffic-simulator/frontend
ExecStart=/usr/bin/python3 serve.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

# Enable and start services
echo "🚀 Enabling services..."
sudo systemctl daemon-reload
sudo systemctl enable traffic-simulator
sudo systemctl enable traffic-simulator-ui

echo "✅ Installation complete!"
echo ""
echo "📋 Next steps:"
echo "1. Edit backend/config.yaml with your website details"
echo "2. Start the services:"
echo "   sudo systemctl start traffic-simulator"
echo "   sudo systemctl start traffic-simulator-ui"
echo "3. Access the dashboard at: http://your-pi-ip:8080"
echo "4. API runs at: http://your-pi-ip:8000"
echo ""
echo "🔧 Useful commands:"
echo "   sudo systemctl status traffic-simulator"
echo "   sudo journalctl -u traffic-simulator -f"
echo "   sudo systemctl restart traffic-simulator"