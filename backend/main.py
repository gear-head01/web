#!/usr/bin/env python3
"""
Website Traffic Simulator - Educational/Testing Tool
Only for use on your own websites
"""

import asyncio
import random
import json
import time
import yaml
from typing import List, Dict, Optional
from dataclasses import dataclass, asdict
from datetime import datetime
from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, HTTPException, BackgroundTasks, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, HttpUrl
import aiohttp
from fake_useragent import UserAgent
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ========== MODELS ==========
class WebsiteConfig(BaseModel):
    url: HttpUrl
    name: str
    target_views_per_day: int = 1000
    target_unique_ratio: float = 0.3
    min_delay: int = 3
    max_delay: int = 30
    enabled: bool = True
    pages: List[str] = ["/"]

class ProxyConfig(BaseModel):
    ip: str
    port: int
    username: Optional[str] = None
    password: Optional[str] = None
    protocol: str = "http"
    country: Optional[str] = None
    last_used: Optional[float] = None
    success_rate: float = 1.0
    enabled: bool = True

class SimulationStats(BaseModel):
    total_views: int = 0
    unique_views: int = 0
    successful_requests: int = 0
    failed_requests: int = 0
    active_sessions: int = 0
    start_time: Optional[float] = None
    websites: Dict[str, Dict] = {}

# ========== SIMULATION ENGINE ==========
class TrafficSimulator:
    def __init__(self):
        self.is_running = False
        self.sessions = {}
        self.proxies: List[ProxyConfig] = []
        self.websites: List[WebsiteConfig] = []
        self.stats = SimulationStats()
        self.user_agent = UserAgent()
        self.scheduler = AsyncIOScheduler()
        self.session_counter = 0
        
        # Load default configuration
        self.load_config()
    
    def load_config(self):
        """Load configuration from YAML file"""
        try:
            with open('config.yaml', 'r') as f:
                config = yaml.safe_load(f)
                if config:
                    self.websites = [WebsiteConfig(**site) for site in config.get('websites', [])]
        except FileNotFoundError:
            logger.info("No config file found, starting with empty configuration")
    
    def save_config(self):
        """Save configuration to YAML file"""
        config = {
            'websites': [site.dict() for site in self.websites]
        }
        with open('config.yaml', 'w') as f:
            yaml.dump(config, f, default_flow_style=False)
    
    def add_proxy(self, proxy_str: str):
        """Parse and add proxy from string format"""
        try:
            if '@' in proxy_str:
                # Format: user:pass@ip:port
                auth, server = proxy_str.split('@')
                username, password = auth.split(':')
                ip, port = server.split(':')
                proxy = ProxyConfig(
                    ip=ip,
                    port=int(port),
                    username=username,
                    password=password
                )
            else:
                # Format: ip:port
                ip, port = proxy_str.split(':')
                proxy = ProxyConfig(ip=ip, port=int(port))
            
            self.proxies.append(proxy)
            return True
        except Exception as e:
            logger.error(f"Failed to parse proxy {proxy_str}: {e}")
            return False
    
    def get_random_proxy(self) -> Optional[ProxyConfig]:
        """Get a random enabled proxy with good success rate"""
        enabled_proxies = [p for p in self.proxies if p.enabled and p.success_rate > 0.7]
        if not enabled_proxies:
            return None
        
        # Weight by success rate
        weights = [p.success_rate for p in enabled_proxies]
        return random.choices(enabled_proxies, weights=weights, k=1)[0]
    
    def generate_session_id(self) -> str:
        """Generate unique session ID for visitor tracking"""
        self.session_counter += 1
        timestamp = int(time.time() * 1000)
        return f"{timestamp}_{self.session_counter}_{random.randint(1000, 9999)}"
    
    async def simulate_visit(self, website: WebsiteConfig):
        """Simulate a single visit to a website"""
        proxy = self.get_random_proxy()
        session_id = self.generate_session_id()
        
        headers = {
            'User-Agent': self.user_agent.random,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept-Encoding': 'gzip, deflate',
            'DNT': '1',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
            'Cache-Control': 'max-age=0',
        }
        
        # Add referrer randomly
        if random.random() > 0.5:
            headers['Referer'] = random.choice([
                'https://www.google.com/',
                'https://www.bing.com/',
                'https://duckduckgo.com/',
                'https://www.facebook.com/',
                'https://twitter.com/',
                'https://www.reddit.com/',
                'https://www.linkedin.com/',
            ])
        
        # Build proxy URL if available
        proxy_url = None
        if proxy:
            if proxy.username and proxy.password:
                proxy_url = f"{proxy.protocol}://{proxy.username}:{proxy.password}@{proxy.ip}:{proxy.port}"
            else:
                proxy_url = f"{proxy.protocol}://{proxy.ip}:{proxy.port}"
        
        try:
            # Setup connector with proxy
            connector = None
            if proxy_url:
                connector = aiohttp.TCPConnector(ssl=False)
            
            timeout = aiohttp.ClientTimeout(total=30)
            
            async with aiohttp.ClientSession(
                connector=connector,
                timeout=timeout,
                headers=headers
            ) as session:
                
                # Visit main page or random subpage
                target_url = str(website.url)
                if website.pages and len(website.pages) > 1:
                    page = random.choice(website.pages)
                    if page != "/":
                        target_url = target_url.rstrip('/') + page
                
                # Simulate human-like delays before request
                await asyncio.sleep(random.uniform(0.5, 2.0))
                
                async with session.get(target_url) as response:
                    if response.status == 200:
                        # Update stats
                        self.stats.successful_requests += 1
                        self.stats.total_views += 1
                        
                        # Check if this is a unique visitor (based on session)
                        if random.random() < website.target_unique_ratio:
                            self.stats.unique_views += 1
                        
                        # Update website-specific stats
                        website_name = website.name
                        if website_name not in self.stats.websites:
                            self.stats.websites[website_name] = {
                                'views': 0,
                                'unique_views': 0
                            }
                        self.stats.websites[website_name]['views'] += 1
                        
                        # Update proxy success rate
                        if proxy:
                            proxy.success_rate = min(1.0, proxy.success_rate + 0.01)
                        
                        logger.info(f"✓ Visit to {website.name} via {proxy.ip if proxy else 'Direct'}")
                        
                        # Simulate page reading time
                        await asyncio.sleep(random.uniform(website.min_delay, website.max_delay))
                        
                        # Random chance to visit another page on same site
                        if random.random() > 0.7 and len(website.pages) > 1:
                            another_page = random.choice([p for p in website.pages if p != page])
                            await asyncio.sleep(random.uniform(1, 3))
                            async with session.get(str(website.url).rstrip('/') + another_page):
                                pass  # Just trigger the request
                        
                        return True
                    else:
                        raise Exception(f"HTTP {response.status}")
                        
        except Exception as e:
            logger.warning(f"✗ Failed visit to {website.name}: {str(e)}")
            self.stats.failed_requests += 1
            
            # Update proxy failure rate
            if proxy:
                proxy.success_rate = max(0.0, proxy.success_rate - 0.05)
                if proxy.success_rate < 0.5:
                    logger.warning(f"Proxy {proxy.ip} failing, disabling")
                    proxy.enabled = False
            
            return False
    
    async def run_simulation_cycle(self):
        """Run one cycle of simulation for all enabled websites"""
        if not self.is_running:
            return
        
        tasks = []
        for website in self.websites:
            if website.enabled:
                # Calculate how many visits this website needs now
                target_per_hour = website.target_views_per_day / 24
                # Add some randomness
                visits_needed = max(1, int(target_per_hour * random.uniform(0.8, 1.2)))
                
                for _ in range(visits_needed):
                    if not self.is_running:
                        break
                    tasks.append(self.simulate_visit(website))
        
        # Run tasks with concurrency limit (3 for Raspberry Pi)
        semaphore = asyncio.Semaphore(3)
        
        async def limited_task(task):
            async with semaphore:
                return await task
        
        if tasks:
            await asyncio.gather(*[limited_task(t) for t in tasks])
    
    def start(self):
        """Start the simulation"""
        if self.is_running:
            return False
        
        self.is_running = True
        self.stats.start_time = time.time()
        
        # Schedule regular simulation cycles
        self.scheduler.add_job(
            self.run_simulation_cycle,
            CronTrigger(minute='*/5'),  # Run every 5 minutes
            id='simulation_cycle'
        )
        
        self.scheduler.start()
        logger.info("🚀 Simulation started")
        return True
    
    def stop(self):
        """Stop the simulation"""
        self.is_running = False
        self.scheduler.remove_job('simulation_cycle')
        logger.info("🛑 Simulation stopped")
    
    def reset_stats(self):
        """Reset all statistics"""
        self.stats = SimulationStats()
        for proxy in self.proxies:
            proxy.success_rate = 1.0
            proxy.enabled = True

# ========== FASTAPI APP ==========
simulator = TrafficSimulator()

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifespan events for FastAPI app"""
    # Startup
    logger.info("Starting Traffic Simulator...")
    yield
    # Shutdown
    simulator.stop()
    logger.info("Traffic Simulator stopped")

app = FastAPI(title="Website Traffic Simulator", lifespan=lifespan)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ========== WEBSOCKET FOR REAL-TIME UPDATES ==========
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []
    
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
    
    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)
    
    async def broadcast_stats(self):
        stats = {
            'type': 'stats_update',
            'data': simulator.stats.dict(),
            'is_running': simulator.is_running,
            'websites_count': len(simulator.websites),
            'proxies_count': len([p for p in simulator.proxies if p.enabled]),
            'timestamp': datetime.now().isoformat()
        }
        for connection in self.active_connections:
            try:
                await connection.send_json(stats)
            except:
                pass

manager = ConnectionManager()

# ========== API ROUTES ==========
@app.get("/")
async def root():
    return {"message": "Website Traffic Simulator API", "status": "running"}

@app.get("/stats")
async def get_stats():
    return {
        **simulator.stats.dict(),
        "is_running": simulator.is_running,
        "uptime": time.time() - simulator.stats.start_time if simulator.stats.start_time else 0,
        "websites": [site.dict() for site in simulator.websites],
        "active_proxies": len([p for p in simulator.proxies if p.enabled]),
        "total_proxies": len(simulator.proxies)
    }

@app.post("/start")
async def start_simulation():
    success = simulator.start()
    return {"status": "started" if success else "already_running"}

@app.post("/stop")
async def stop_simulation():
    simulator.stop()
    return {"status": "stopped"}

@app.post("/reset")
async def reset_simulation():
    simulator.reset_stats()
    return {"status": "reset"}

@app.post("/websites/add")
async def add_website(website: WebsiteConfig):
    simulator.websites.append(website)
    simulator.save_config()
    return {"status": "added", "website": website.dict()}

@app.delete("/websites/{name}")
async def remove_website(name: str):
    simulator.websites = [w for w in simulator.websites if w.name != name]
    simulator.save_config()
    return {"status": "removed"}

@app.post("/proxies/add")
async def add_proxies(proxies: List[str]):
    added = 0
    failed = 0
    for proxy_str in proxies:
        if simulator.add_proxy(proxy_str.strip()):
            added += 1
        else:
            failed += 1
    return {"status": "processed", "added": added, "failed": failed}

@app.get("/proxies")
async def list_proxies():
    return [p.dict() for p in simulator.proxies]

@app.post("/proxies/clear")
async def clear_proxies():
    simulator.proxies = []
    return {"status": "cleared"}

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            # Keep connection alive
            await websocket.receive_text()
            # Send current stats every 5 seconds
            await asyncio.sleep(5)
            await manager.broadcast_stats()
    except WebSocketDisconnect:
        manager.disconnect(websocket)

# ========== BACKGROUND TASK ==========
async def broadcast_task():
    """Background task to broadcast stats to WebSocket clients"""
    while True:
        if manager.active_connections:
            await manager.broadcast_stats()
        await asyncio.sleep(2)

@app.on_event("startup")
async def startup_event():
    """Start background tasks on startup"""
    asyncio.create_task(broadcast_task())

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=8000,
        log_level="info",
        access_log=True,
        loop="asyncio"
    )