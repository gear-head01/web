class TrafficSimulatorUI {
    constructor() {
        this.apiBase = 'http://localhost:8000';
        this.ws = null;
        this.stats = null;
        this.websites = [];
        this.proxies = [];
        this.isConnected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        
        this.initialize();
    }
    
    async initialize() {
        this.bindEvents();
        await this.testConnection();
        await this.connectWebSocket();
        await this.loadInitialData();
        this.updateStatus('Connected to API', 'success');
    }
    
    bindEvents() {
        // Control buttons
        document.getElementById('startBtn').addEventListener('click', () => this.startSimulation());
        document.getElementById('stopBtn').addEventListener('click', () => this.stopSimulation());
        document.getElementById('resetBtn').addEventListener('click', () => this.resetStats());
        
        // Website management
        document.getElementById('addWebsiteBtn').addEventListener('click', () => this.addWebsite());
        
        // Proxy management
        document.getElementById('addProxiesBtn').addEventListener('click', () => this.addProxies());
        document.getElementById('clearProxiesBtn').addEventListener('click', () => this.clearProxies());
        
        // Log controls
        document.getElementById('clearLogBtn').addEventListener('click', () => this.clearLog());
        document.getElementById('exportLogBtn').addEventListener('click', () => this.exportLog());
    }
    
    async testConnection() {
        try {
            const response = await fetch(`${this.apiBase}/`);
            if (response.ok) {
                this.isConnected = true;
                this.updateStatusBadge('connected');
            }
        } catch (error) {
            this.isConnected = false;
            this.updateStatusBadge('disconnected');
            this.showToast('Cannot connect to backend API', 'error');
        }
    }
    
    async connectWebSocket() {
        try {
            this.ws = new WebSocket(`ws://${window.location.hostname}:8000/ws`);
            
            this.ws.onopen = () => {
                this.reconnectAttempts = 0;
                this.updateStatus('WebSocket connected', 'success');
            };
            
            this.ws.onmessage = (event) => {
                const data = JSON.parse(event.data);
                this.handleWebSocketMessage(data);
            };
            
            this.ws.onclose = () => {
                this.updateStatus('WebSocket disconnected', 'error');
                this.attemptReconnect();
            };
            
            this.ws.onerror = (error) => {
                console.error('WebSocket error:', error);
            };
            
        } catch (error) {
            console.error('Failed to connect WebSocket:', error);
        }
    }
    
    async attemptReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
            
            this.updateStatus(`Reconnecting in ${delay/1000}s...`, 'warning');
            
            setTimeout(() => {
                this.connectWebSocket();
            }, delay);
        }
    }
    
    handleWebSocketMessage(data) {
        switch (data.type) {
            case 'stats_update':
                this.updateDashboard(data.data);
                this.updateWebsiteStats(data.data.websites || {});
                break;
        }
    }
    
    async loadInitialData() {
        try {
            // Load stats
            const statsResponse = await fetch(`${this.apiBase}/stats`);
            if (statsResponse.ok) {
                this.stats = await statsResponse.json();
                this.updateDashboard(this.stats);
            }
            
            // Load proxies
            const proxiesResponse = await fetch(`${this.apiBase}/proxies`);
            if (proxiesResponse.ok) {
                this.proxies = await proxiesResponse.json();
                this.updateProxyStats();
            }
            
        } catch (error) {
            console.error('Failed to load initial data:', error);
        }
    }
    
    updateDashboard(stats) {
        // Update main stats
        document.getElementById('totalViews').textContent = this.formatNumber(stats.total_views || 0);
        document.getElementById('uniqueViews').textContent = this.formatNumber(stats.unique_views || 0);
        
        // Calculate success rate
        const totalRequests = (stats.successful_requests || 0) + (stats.failed_requests || 0);
        const successRate = totalRequests > 0 ? 
            Math.round((stats.successful_requests || 0) / totalRequests * 100) : 100;
        document.getElementById('successRate').textContent = `${successRate}%`;
        
        // Update active sessions
        document.getElementById('activeSessions').textContent = stats.active_sessions || 0;
        
        // Update uptime
        if (stats.start_time) {
            const uptime = Math.floor((Date.now()/1000) - stats.start_time);
            document.getElementById('uptime').textContent = this.formatDuration(uptime);
        }
        
        // Update website and proxy counts
        document.getElementById('activeWebsites').textContent = stats.websites_count || 0;
        document.getElementById('activeProxies').textContent = stats.proxies_count || 0;
    }
    
    updateWebsiteStats(websites) {
        const container = document.getElementById('websitesStats');
        if (!container) return;
        
        let html = '';
        
        for (const [name, stats] of Object.entries(websites)) {
            html += `
                <div class="website-stat-item">
                    <div class="website-stat-header">
                        <h4>${name}</h4>
                        <span class="stat-badge">${stats.views || 0} views</span>
                    </div>
                    <div class="progress-bar" style="margin: 10px 0;">
                        <div class="progress-fill" style="width: ${Math.min(100, (stats.unique_views || 0) / Math.max(1, stats.views) * 100)}%"></div>
                    </div>
                    <div class="website-stat-details">
                        <span>Unique: ${stats.unique_views || 0}</span>
                        <span>Rate: ${Math.round((stats.unique_views || 0) / Math.max(1, stats.views) * 100)}%</span>
                    </div>
                </div>
            `;
        }
        
        container.innerHTML = html;
    }
    
    updateProxyStats() {
        const total = this.proxies.length;
        const healthy = this.proxies.filter(p => p.enabled && p.success_rate > 0.7).length;
        const healthPercent = total > 0 ? (healthy / total) * 100 : 100;
        
        document.getElementById('totalProxies').textContent = total;
        document.getElementById('healthyProxies').textContent = healthy;
        document.getElementById('proxyHealthBar').style.width = `${healthPercent}%`;
    }
    
    async startSimulation() {
        try {
            const response = await fetch(`${this.apiBase}/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            
            if (response.ok) {
                this.showToast('Simulation started successfully', 'success');
                this.updateStatus('Simulation running', 'success');
            }
        } catch (error) {
            this.showToast('Failed to start simulation', 'error');
        }
    }
    
    async stopSimulation() {
        try {
            const response = await fetch(`${this.apiBase}/stop`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            
            if (response.ok) {
                this.showToast('Simulation stopped', 'warning');
                this.updateStatus('Simulation stopped', 'warning');
            }
        } catch (error) {
            this.showToast('Failed to stop simulation', 'error');
        }
    }
    
    async resetStats() {
        if (confirm('Are you sure you want to reset all statistics?')) {
            try {
                const response = await fetch(`${this.apiBase}/reset`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' }
                });
                
                if (response.ok) {
                    this.showToast('Statistics reset successfully', 'success');
                    this.updateDashboard({});
                }
            } catch (error) {
                this.showToast('Failed to reset statistics', 'error');
            }
        }
    }
    
    async addWebsite() {
        const name = document.getElementById('siteName').value.trim();
        const url = document.getElementById('siteUrl').value.trim();
        const dailyTarget = parseInt(document.getElementById('dailyTarget').value) || 1000;
        const uniquePercent = parseInt(document.getElementById('uniquePercent').value) || 30;
        
        if (!name || !url) {
            this.showToast('Please enter website name and URL', 'warning');
            return;
        }
        
        const website = {
            name: name,
            url: url,
            target_views_per_day: dailyTarget,
            target_unique_ratio: uniquePercent / 100,
            min_delay: 5,
            max_delay: 20,
            enabled: true,
            pages: ["/"]
        };
        
        try {
            const response = await fetch(`${this.apiBase}/websites/add`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(website)
            });
            
            if (response.ok) {
                this.showToast(`Website "${name}" added successfully`, 'success');
                this.addWebsiteToList(website);
                this.clearForm();
            }
        } catch (error) {
            this.showToast('Failed to add website', 'error');
        }
    }
    
    addWebsiteToList(website) {
        const container = document.getElementById('websitesList');
        const websiteElement = document.createElement('div');
        websiteElement.className = 'website-item';
        websiteElement.innerHTML = `
            <div class="website-info">
                <h4>${website.name}</h4>
                <p>${website.url} • Target: ${website.target_views_per_day}/day</p>
            </div>
            <div class="website-actions">
                <label class="toggle-switch">
                    <input type="checkbox" checked disabled>
                    <span class="toggle-slider"></span>
                </label>
                <button class="btn btn-small btn-danger" onclick="ui.removeWebsite('${website.name}')">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `;
        
        container.appendChild(websiteElement);
    }
    
    async removeWebsite(name) {
        if (confirm(`Remove website "${name}"?`)) {
            try {
                const response = await fetch(`${this.apiBase}/websites/${encodeURIComponent(name)}`, {
                    method: 'DELETE'
                });
                
                if (response.ok) {
                    this.showToast(`Website "${name}" removed`, 'success');
                    this.loadInitialData();
                }
            } catch (error) {
                this.showToast('Failed to remove website', 'error');
            }
        }
    }
    
    async addProxies() {
        const proxyInput = document.getElementById('proxyInput').value.trim();
        if (!proxyInput) {
            this.showToast('Please enter proxy list', 'warning');
            return;
        }
        
        const proxies = proxyInput.split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0);
        
        try {
            const response = await fetch(`${this.apiBase}/proxies/add`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(proxies)
            });
            
            const result = await response.json();
            
            if (response.ok) {
                this.showToast(`Added ${result.added} proxies, ${result.failed} failed`, 'success');
                document.getElementById('proxyInput').value = '';
                this.loadInitialData();
            }
        } catch (error) {
            this.showToast('Failed to add proxies', 'error');
        }
    }
    
    async clearProxies() {
        if (confirm('Clear all proxies?')) {
            try {
                const response = await fetch(`${this.apiBase}/proxies/clear`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' }
                });
                
                if (response.ok) {
                    this.showToast('All proxies cleared', 'success');
                    this.loadInitialData();
                }
            } catch (error) {
                this.showToast('Failed to clear proxies', 'error');
            }
        }
    }
    
    clearForm() {
        document.getElementById('siteName').value = '';
        document.getElementById('siteUrl').value = '';
        document.getElementById('dailyTarget').value = '1000';
        document.getElementById('uniquePercent').value = '30';
    }
    
    clearLog() {
        const logContainer = document.getElementById('activityLog');
        logContainer.innerHTML = `
            <div class="log-entry">
                <span class="timestamp">[${this.getTimeString()}]</span>
                <span class="message">Log cleared</span>
            </div>
        `;
    }
    
    exportLog() {
        const logEntries = document.querySelectorAll('.log-entry');
        let logText = 'Traffic Simulator Log\n====================\n\n';
        
        logEntries.forEach(entry => {
            const timestamp = entry.querySelector('.timestamp').textContent;
            const message = entry.querySelector('.message').textContent;
            logText += `${timestamp} ${message}\n`;
        });
        
        const blob = new Blob([logText], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `traffic-simulator-log-${new Date().toISOString().split('T')[0]}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
    
    updateStatus(message, type = 'info') {
        this.addLogEntry(message, type);
    }
    
    updateStatusBadge(status) {
        const badge = document.getElementById('statusBadge');
        const dot = badge.querySelector('.dot');
        
        switch (status) {
            case 'connected':
                badge.innerHTML = '<span class="dot" style="background: #48bb78;"></span><span>Connected</span>';
                break;
            case 'disconnected':
                badge.innerHTML = '<span class="dot" style="background: #f56565;"></span><span>Disconnected</span>';
                break;
            case 'running':
                badge.innerHTML = '<span class="dot" style="background: #ed8936; animation: pulse 1s infinite;"></span><span>Running</span>';
                break;
        }
    }
    
    addLogEntry(message, type = 'info') {
        const container = document.getElementById('activityLog');
        const entry = document.createElement('div');
        entry.className = 'log-entry';
        
        let icon = 'ℹ️';
        if (type === 'success') icon = '✅';
        if (type === 'error') icon = '❌';
        if (type === 'warning') icon = '⚠️';
        
        entry.innerHTML = `
            <span class="timestamp">[${this.getTimeString()}]</span>
            <span class="message">${icon} ${message}</span>
        `;
        
        container.appendChild(entry);
        container.scrollTop = container.scrollHeight;
    }
    
    showToast(message, type = 'info') {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.className = `toast ${type}`;
        
        // Show toast
        setTimeout(() => {
            toast.classList.add('show');
        }, 10);
        
        // Hide after 3 seconds
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }
    
    getTimeString() {
        const now = new Date();
        return now.toTimeString().split(' ')[0];
    }
    
    formatNumber(num) {
        if (num >= 1000000) {
            return (num / 1000000).toFixed(1) + 'M';
        }
        if (num >= 1000) {
            return (num / 1000).toFixed(1) + 'K';
        }
        return num.toString();
    }
    
    formatDuration(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;
        
        if (hours > 0) {
            return `${hours}h ${minutes}m ${secs}s`;
        } else if (minutes > 0) {
            return `${minutes}m ${secs}s`;
        } else {
            return `${secs}s`;
        }
    }
}

// Initialize the application
let ui;
document.addEventListener('DOMContentLoaded', () => {
    ui = new TrafficSimulatorUI();
    
    // Expose ui globally for inline onclick handlers
    window.ui = ui;
    
    // Add initial log entry
    ui.addLogEntry('Dashboard initialized and ready', 'success');
});