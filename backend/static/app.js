/**
 * Apex Sentinel // Frontend Logic
 * Core JavaScript application managing state, DOM events, REST communication, and chart rendering.
 */

// Global State
const state = {
    activeTab: 'live-feed-tab',
    isStreaming: false,
    streamTimer: null,
    totalEvaluated: 0,
    flaggedCount: 0,
    totalFraudScoreSum: 0.0,
    sandboxFeatures: {},
    historicalTransactions: [],
    selectedTransaction: null,
    metrics: null,
    pagination: {
        limit: 12,
        offset: 0,
        total: 0
    },
    charts: {
        liveGauge: null,
        featureImportance: null
    }
};

// Feature groupings for the Sandbox Sliders
const featureGroups = {
    behavior: [
        { name: "V1", default: 0.0 },
        { name: "V2", default: 0.0 },
        { name: "V3", default: 0.0 },
        { name: "V5", default: 0.0 },
        { name: "V7", default: 0.0 },
        { name: "V9", default: 0.0 },
        { name: "V20", default: 0.0 },
        { name: "V27", default: 0.0 }
    ],
    device: [
        { name: "V4", default: 0.0 },
        { name: "V6", default: 0.0 },
        { name: "V8", default: 0.0 },
        { name: "V10", default: 0.0 },
        { name: "V19", default: 0.0 },
        { name: "V25", default: 0.0 },
        { name: "V26", default: 0.0 }
    ],
    location: [
        { name: "V11", default: 0.0 },
        { name: "V13", default: 0.0 },
        { name: "V15", default: 0.0 },
        { name: "V18", default: 0.0 },
        { name: "V21", default: 0.0 },
        { name: "V28", default: 0.0 }
    ],
    velocity: [
        { name: "V12", default: 0.0 },
        { name: "V14", default: 0.0 },
        { name: "V16", default: 0.0 },
        { name: "V22", default: 0.0 },
        { name: "V23", default: 0.0 },
        { name: "V24", default: 0.0 }
    ]
};

// Abstract descriptions for PCA features
const featureDescriptions = {
    V1: "Tx Frequency (24h)", V2: "Distance from Billing", V3: "Merchant Risk Score",
    V4: "Device Velocity", V5: "Billing-Shipping Match", V6: "IP Geodistance",
    V7: "Time-of-day Risk", V8: "Card Present Flag", V9: "Amount Ratio",
    V10: "MOTO Anomaly", V11: "Country Risk Coeff", V12: "High-risk Merchant Category",
    V13: "CVV Failure History", V14: "Velocity Attempts (1h)", V15: "Zip Code Risk",
    V16: "Declined Count (24h)", V17: "Credit Utilization", V18: "Password Age Risk",
    V19: "Device Trust Score", V20: "Atypical Category Match", V21: "ATM Pattern Spike",
    V22: "Online Shopping Spike", V23: "Conversion Risk", V24: "P2P Transfer Vel",
    V25: "Device Age Flag", V26: "VPN/Proxy Detection", V27: "User Age-Spend match",
    V28: "Account Recovery Spikes"
};

// API Base URL
const API_BASE = window.location.origin;

// DOM Elements Loaded Event
document.addEventListener("DOMContentLoaded", () => {
    // Initialize Lucide Icons
    lucide.createIcons();
    
    // Core setup
    initializeState();
    setupNavigation();
    setupSandboxSliders();
    setupSimulation();
    setupHistoricalInspector();
    setupAuditDrawer();
    setupRetrain();
    
    // Initialize charts and load status/metrics
    setTimeout(() => {
        initCharts();
        loadSystemStatus();
        loadMetrics();
        fetchTransactions();
    }, 100);
});

// Init Default State values
function initializeState() {
    // Sliders state initialization
    for (const group in featureGroups) {
        featureGroups[group].forEach(item => {
            state.sandboxFeatures[item.name] = item.default;
        });
    }
    state.sandboxFeatures["V17"] = 0.0; // include V17 manually (handled in categories or as a core behavior)
    // Make sure V17 is in list
    if (!featureGroups.behavior.find(x => x.name === "V17")) {
        featureGroups.behavior.push({ name: "V17", default: 0.0 });
    }
}

// --------------------------------------------------------------------------
// Navigation & Tab Switching
// --------------------------------------------------------------------------
function setupNavigation() {
    const tabs = document.querySelectorAll(".tab-btn");
    tabs.forEach(tab => {
        tab.addEventListener("click", () => {
            const targetTab = tab.getAttribute("data-tab");
            
            // Toggle active buttons
            tabs.forEach(t => t.classList.remove("active"));
            tab.classList.add("active");
            
            // Toggle active contents
            const contents = document.querySelectorAll(".tab-content");
            contents.forEach(c => c.classList.remove("active-tab"));
            
            const targetElement = document.getElementById(targetTab);
            if (targetElement) {
                targetElement.classList.add("active-tab");
            }
            
            state.activeTab = targetTab;
            
            // Handle ECharts resize when tab switches
            if (targetTab === 'analytics-tab' && state.charts.featureImportance) {
                setTimeout(() => state.charts.featureImportance.resize(), 50);
            }
            if (targetTab === 'live-feed-tab' && state.charts.liveGauge) {
                setTimeout(() => state.charts.liveGauge.resize(), 50);
            }
        });
    });
}

// --------------------------------------------------------------------------
// Model Feature Sandbox Logic
// --------------------------------------------------------------------------
function setupSandboxSliders() {
    // Generate Sliders dynamically in their subtab lists
    for (const group in featureGroups) {
        const container = document.getElementById(`sliders-${group}-list`);
        if (!container) continue;
        
        container.innerHTML = "";
        featureGroups[group].forEach(feat => {
            const row = document.createElement("div");
            row.className = "slider-row";
            
            const desc = featureDescriptions[feat.name] || "Engineered PCA Anomaly";
            
            row.innerHTML = `
                <div class="slider-info-block">
                    <label for="slider-${feat.name}">${feat.name}</label>
                    <span class="slider-desc" title="${desc}">${desc}</span>
                </div>
                <input type="range" class="slider-input" id="slider-${feat.name}" 
                       min="-5.0" max="5.0" step="0.1" value="${feat.default}">
                <span class="slider-val" id="val-${feat.name}">0.0</span>
            `;
            
            container.appendChild(row);
            
            // Event listener
            const slider = row.querySelector(`.slider-input`);
            const valLabel = row.querySelector(`.slider-val`);
            
            slider.addEventListener("input", (e) => {
                const val = parseFloat(e.target.value);
                valLabel.textContent = val.toFixed(1);
                state.sandboxFeatures[feat.name] = val;
                triggerSandboxPrediction();
            });
        });
    }
    
    // Core amount and time input listeners
    document.getElementById("input-amount").addEventListener("input", triggerSandboxPrediction);
    document.getElementById("input-time").addEventListener("input", triggerSandboxPrediction);
    
    // Reset button
    document.getElementById("btn-reset-sliders").addEventListener("click", () => {
        document.getElementById("input-amount").value = "88.0";
        document.getElementById("input-time").value = "86400";
        
        for (const feat in state.sandboxFeatures) {
            state.sandboxFeatures[feat] = 0.0;
            const slider = document.getElementById(`slider-${feat}`);
            if (slider) slider.value = "0.0";
            const label = document.getElementById(`val-${feat}`);
            if (label) label.textContent = "0.0";
        }
        triggerSandboxPrediction();
    });
    
    // Sub-tab logic within Sandbox
    const subTabs = document.querySelectorAll(".sub-tab-btn");
    subTabs.forEach(btn => {
        btn.addEventListener("click", () => {
            const target = btn.getAttribute("data-subtab");
            
            subTabs.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            
            const contents = document.querySelectorAll(".sub-tab-content");
            contents.forEach(c => c.classList.remove("active-subtab"));
            
            document.getElementById(`subtab-${target}`).classList.add("active-subtab");
        });
    });
    
    // Trigger initial prediction
    triggerSandboxPrediction();
}

// Predict Sandbox slider state via API
let sandboxTimeout = null;
function triggerSandboxPrediction() {
    // Throttle prediction to avoid high frequency API spam
    clearTimeout(sandboxTimeout);
    sandboxTimeout = setTimeout(async () => {
        const amount = parseFloat(document.getElementById("input-amount").value) || 0.0;
        const timeVal = parseFloat(document.getElementById("input-time").value) || 0.0;
        
        try {
            const res = await fetch(`${API_BASE}/api/predict`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    Time: timeVal,
                    Amount: amount,
                    features: state.sandboxFeatures
                })
            });
            
            if (!res.ok) throw new Error("Sandbox evaluation failed.");
            
            const data = await res.json();
            updateSandboxResults(data);
        } catch (err) {
            console.error(err);
        }
    }, 150);
}

// Update Sandbox output UI
function updateSandboxResults(data) {
    const probPercent = data.fraud_probability * 100;
    const probText = document.getElementById("sandbox-probability-text");
    const riskBadge = document.getElementById("sandbox-risk-badge-level");
    const progressFill = document.getElementById("sandbox-probability-fill");
    
    // Update probability texts
    probText.textContent = `${probPercent.toFixed(2)}%`;
    progressFill.style.width = `${probPercent}%`;
    
    // Risk classes and labels
    riskBadge.className = "sandbox-risk-badge mt-3";
    probText.className = "font-mono";
    progressFill.className = "progress-bar-fill";
    
    if (data.risk_level === "High") {
        riskBadge.classList.add("high");
        riskBadge.textContent = "CRITICAL FRAUD RISK";
        probText.classList.add("text-accent-red");
        progressFill.classList.add("bg-accent-red");
    } else if (data.risk_level === "Medium") {
        riskBadge.classList.add("medium");
        riskBadge.textContent = "SUSPICIOUS FRAUD RISK";
        probText.classList.add("text-accent-yellow");
        progressFill.classList.add("bg-accent-yellow");
    } else {
        riskBadge.classList.add("low");
        riskBadge.textContent = "SECURE / LOW RISK";
        probText.classList.add("text-accent-green");
        progressFill.classList.add("bg-accent-green");
    }
    
    // Populates Top Contributors list
    const contribList = document.getElementById("sandbox-contributors-list");
    contribList.innerHTML = "";
    
    data.top_contributors.forEach(c => {
        const item = document.createElement("div");
        item.className = "contributor-item";
        
        const infClass = c.influence >= 0 ? "positive" : "negative";
        const infArrow = c.influence >= 0 ? "▲" : "▼";
        
        item.innerHTML = `
            <span class="contributor-feat">${c.feature}</span>
            <span class="contributor-label" title="${c.label}">${c.label}</span>
            <span class="contributor-weight ${infClass}">
                ${infArrow} ${Math.abs(c.influence).toFixed(3)}
            </span>
        `;
        contribList.appendChild(item);
    });
}

// --------------------------------------------------------------------------
// Real-time Simulation Feed (Tab 1)
// --------------------------------------------------------------------------
function setupSimulation() {
    const btnToggle = document.getElementById("btn-toggle-simulation");
    const btnSingle = document.getElementById("btn-trigger-single");
    const btnClear = document.getElementById("btn-clear-feed");
    
    btnToggle.addEventListener("click", () => {
        if (state.isStreaming) {
            stopStream();
        } else {
            startStream();
        }
    });
    
    btnSingle.addEventListener("click", () => {
        simulateTransaction();
    });
    
    btnClear.addEventListener("click", () => {
        const feed = document.getElementById("live-transaction-feed");
        feed.innerHTML = `
            <div class="feed-placeholder flex-center-col">
                <i data-lucide="inbox" class="icon-lg text-muted mb-3"></i>
                <p>Live stream idle. Click "Start Ingest Stream" to begin monitoring.</p>
            </div>
        `;
        lucide.createIcons();
        
        // Reset counters
        state.totalEvaluated = 0;
        state.flaggedCount = 0;
        state.totalFraudScoreSum = 0.0;
        
        document.getElementById("total-stream-count").textContent = "0";
        document.getElementById("flagged-count").textContent = "0";
        document.getElementById("avg-fraud-score").textContent = "0.00%";
        
        updateLiveGauge(0);
        
        // Hide badge alert
        const alertCounter = document.getElementById("alert-counter");
        alertCounter.textContent = "0";
        alertCounter.style.display = "none";
    });
}

function startStream() {
    state.isStreaming = true;
    
    const btn = document.getElementById("btn-toggle-simulation");
    btn.innerHTML = `<i data-lucide="pause" class="icon-sm"></i><span>Pause Ingest Stream</span>`;
    btn.className = "btn btn-danger flex-center gap-2";
    
    document.getElementById("stream-status-text").textContent = "MONITORING";
    document.getElementById("stream-status-text").className = "text-accent-green";
    
    lucide.createIcons();
    
    // Simulate transaction arrival randomly between 800ms to 2000ms
    const runSimInterval = () => {
        simulateTransaction();
        const nextTime = randomInt(800, 2200);
        state.streamTimer = setTimeout(runSimInterval, nextTime);
    };
    state.streamTimer = setTimeout(runSimInterval, 1000);
}

function stopStream() {
    state.isStreaming = false;
    clearTimeout(state.streamTimer);
    
    const btn = document.getElementById("btn-toggle-simulation");
    btn.innerHTML = `<i data-lucide="play" class="icon-sm"></i><span>Start Ingest Stream</span>`;
    btn.className = "btn btn-primary flex-center gap-2";
    
    document.getElementById("stream-status-text").textContent = "PAUSED";
    document.getElementById("stream-status-text").className = "text-accent-red";
    
    lucide.createIcons();
}

async function simulateTransaction() {
    try {
        const res = await fetch(`${API_BASE}/api/simulate`);
        if (!res.ok) throw new Error("Transaction ingestion failed.");
        const txn = await res.json();
        
        // Add to UI feed
        addTxToLiveFeed(txn);
        
        // Update counts
        state.totalEvaluated += 1;
        state.totalFraudScoreSum += txn.fraud_probability;
        if (txn.fraud_probability > 0.75) {
            state.flaggedCount += 1;
        }
        
        // Update statistics displays
        document.getElementById("total-stream-count").textContent = state.totalEvaluated;
        document.getElementById("flagged-count").textContent = state.flaggedCount;
        
        const avgScore = (state.totalFraudScoreSum / state.totalEvaluated) * 100;
        document.getElementById("avg-fraud-score").textContent = `${avgScore.toFixed(2)}%`;
        
        // Update alert counter badge if not on tab 1
        if (state.activeTab !== "live-feed-tab" && txn.fraud_probability > 0.75) {
            const alertCounter = document.getElementById("alert-counter");
            const currVal = parseInt(alertCounter.textContent) || 0;
            alertCounter.textContent = currVal + 1;
            alertCounter.style.display = "inline-block";
        }
        
        // Update risk gauge chart
        updateLiveGauge(txn.fraud_probability * 100);
        
    } catch (err) {
        console.error(err);
    }
}

function addTxToLiveFeed(tx) {
    const feed = document.getElementById("live-transaction-feed");
    const placeholder = feed.querySelector(".feed-placeholder");
    if (placeholder) placeholder.remove();
    
    const isFraud = tx.fraud_probability > 0.75;
    const item = document.createElement("div");
    item.className = `feed-item ${isFraud ? 'flagged-fraud' : ''}`;
    item.setAttribute("data-txn-id", tx.id);
    
    const iconName = isFraud ? "shield-alert" : "check-circle";
    const iconColor = isFraud ? "fraud" : "benign";
    const riskLabel = tx.risk_level;
    const scoreColor = isFraud ? "text-accent-red" : (tx.fraud_probability > 0.35 ? "text-accent-yellow" : "text-accent-green");
    
    item.innerHTML = `
        <div class="feed-item-icon-wrapper ${iconColor}">
            <i data-lucide="${iconName}"></i>
        </div>
        <div class="feed-item-details">
            <span class="feed-item-merchant">${tx.merchant}</span>
            <span class="feed-item-meta">${tx.category} • ${tx.timestamp_formatted}</span>
        </div>
        <span class="feed-item-amount">$${tx.amount.toFixed(2)}</span>
        <div class="feed-item-score-pill">
            <span class="score-pill-val ${scoreColor}">${(tx.fraud_probability * 100).toFixed(1)}%</span>
            <span class="text-xs text-muted">Risk: ${riskLabel}</span>
        </div>
    `;
    
    // Add click event to open investigation drawer
    item.addEventListener("click", () => {
        openAuditDrawer(tx);
    });
    
    // Ingest at the top
    feed.insertBefore(item, feed.firstChild);
    
    // Keep max 80 elements in feed DOM to preserve performance
    if (feed.children.length > 80) {
        feed.removeChild(feed.lastChild);
    }
    
    lucide.createIcons({
        attrs: {
            "class": "icon-sm"
        },
        nameAttr: "data-lucide",
        node: item
    });
}

// --------------------------------------------------------------------------
// Historical Records Log Tab & Table (Tab 4)
// --------------------------------------------------------------------------
function setupHistoricalInspector() {
    const selCat = document.getElementById("filter-category");
    const selRisk = document.getElementById("filter-risk");
    
    selCat.addEventListener("change", () => {
        state.pagination.offset = 0;
        fetchTransactions();
    });
    selRisk.addEventListener("change", () => {
        state.pagination.offset = 0;
        fetchTransactions();
    });
    
    // Pagination
    document.getElementById("btn-page-prev").addEventListener("click", () => {
        if (state.pagination.offset > 0) {
            state.pagination.offset -= state.pagination.limit;
            fetchTransactions();
        }
    });
    
    document.getElementById("btn-page-next").addEventListener("click", () => {
        if (state.pagination.offset + state.pagination.limit < state.pagination.total) {
            state.pagination.offset += state.pagination.limit;
            fetchTransactions();
        }
    });
}

async function fetchTransactions() {
    const category = document.getElementById("filter-category").value;
    const risk = document.getElementById("filter-risk").value;
    
    try {
        const url = `${API_BASE}/api/transactions?limit=${state.pagination.limit}&offset=${state.pagination.offset}&category=${category}&risk=${risk}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error("Failed fetching records.");
        
        const data = await res.json();
        state.pagination.total = data.total;
        
        renderTransactionTable(data.transactions);
        updatePaginationDisplay();
    } catch (err) {
        console.error(err);
    }
}

function renderTransactionTable(transactions) {
    const tbody = document.getElementById("transaction-table-body");
    tbody.innerHTML = "";
    
    if (transactions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">No records match filter constraints.</td></tr>`;
        return;
    }
    
    transactions.forEach(tx => {
        const row = document.createElement("tr");
        row.setAttribute("data-txn-id", tx.id);
        
        const isFraud = tx.risk_level === "High";
        const riskClass = tx.risk_level.toLowerCase();
        
        const statusClass = tx.status.toLowerCase();
        
        row.innerHTML = `
            <td class="font-mono text-sm font-semibold">${tx.id}</td>
            <td>${tx.timestamp_formatted}</td>
            <td class="font-semibold">${tx.merchant}</td>
            <td>${tx.category}</td>
            <td class="font-mono font-bold">$${tx.amount.toFixed(2)}</td>
            <td>
                <span class="table-badge ${riskClass}">${(tx.fraud_probability * 100).toFixed(1)}% (${tx.risk_level})</span>
            </td>
            <td>
                <span class="table-status-pill ${statusClass}">${tx.status}</span>
            </td>
            <td class="text-center">
                <button class="btn btn-secondary btn-icon icon-xs btn-inspect-row">
                    <i data-lucide="eye" class="icon-sm"></i>
                </button>
            </td>
        `;
        
        // Inspect row clicks
        const openInspector = () => {
            // Remove selection class from others
            tbody.querySelectorAll("tr").forEach(r => r.classList.remove("selected-row"));
            row.classList.add("selected-row");
            openAuditDrawer(tx);
        };
        
        row.addEventListener("click", openInspector);
        row.querySelector(".btn-inspect-row").addEventListener("click", (e) => {
            e.stopPropagation();
            openInspector();
        });
        
        tbody.appendChild(row);
    });
    
    lucide.createIcons({
        attrs: {
            "class": "icon-sm"
        },
        nameAttr: "data-lucide",
        node: tbody
    });
}

function updatePaginationDisplay() {
    const info = document.getElementById("pagination-info");
    const prevBtn = document.getElementById("btn-page-prev");
    const nextBtn = document.getElementById("btn-page-next");
    
    const start = state.pagination.total === 0 ? 0 : state.pagination.offset + 1;
    const end = Math.min(state.pagination.offset + state.pagination.limit, state.pagination.total);
    
    info.textContent = `Showing ${start}-${end} of ${state.pagination.total} entries`;
    
    prevBtn.disabled = state.pagination.offset === 0;
    nextBtn.disabled = state.pagination.offset + state.pagination.limit >= state.pagination.total;
}

// --------------------------------------------------------------------------
// Slide-out Investigation Drawer Panel
// --------------------------------------------------------------------------
function setupAuditDrawer() {
    const drawer = document.getElementById("investigation-drawer");
    const closeBtn = drawer.querySelector(".btn-close-drawer");
    
    closeBtn.addEventListener("click", () => {
        drawer.classList.remove("active");
        state.selectedTransaction = null;
        
        // Clean highlight from transaction log row
        document.querySelectorAll("#transaction-table-body tr").forEach(r => r.classList.remove("selected-row"));
    });
    
    // Actions
    document.getElementById("btn-audit-approve").addEventListener("click", () => {
        takeAuditAction("approve");
    });
    
    document.getElementById("btn-audit-reject").addEventListener("click", () => {
        takeAuditAction("reject");
    });
}

function openAuditDrawer(tx) {
    state.selectedTransaction = tx;
    const drawer = document.getElementById("investigation-drawer");
    
    // Fill values
    document.getElementById("audit-id").textContent = tx.id;
    document.getElementById("audit-timestamp").textContent = tx.timestamp_formatted;
    document.getElementById("audit-amount").textContent = `$${tx.amount.toFixed(2)}`;
    document.getElementById("audit-merchant").textContent = tx.merchant;
    document.getElementById("audit-category").textContent = tx.category;
    document.getElementById("audit-cardholder").textContent = tx.cardholder;
    document.getElementById("audit-card").textContent = `${tx.card_type} (Ending *${tx.card_last4})`;
    
    // Resolution Status
    const statusEl = document.getElementById("audit-status");
    statusEl.textContent = tx.status;
    statusEl.className = "val font-semibold";
    if (tx.status === "Approved") statusEl.classList.add("text-accent-green");
    else if (tx.status === "Flagged") statusEl.classList.add("text-accent-red");
    else statusEl.classList.add("text-muted");
    
    // Probability Gauge
    const probPercent = tx.fraud_probability * 100;
    const probEl = document.getElementById("audit-fraud-prob");
    probEl.textContent = `${probPercent.toFixed(2)}%`;
    probEl.className = "gauge-percentage font-mono";
    
    const riskEl = document.getElementById("audit-risk-level");
    riskEl.textContent = `${tx.risk_level} RISK`;
    riskEl.className = "risk-badge mt-2";
    
    if (tx.risk_level === "High") {
        probEl.classList.add("text-accent-red");
        riskEl.classList.add("HIGH");
    } else if (tx.risk_level === "Medium") {
        probEl.classList.add("text-accent-yellow");
        riskEl.classList.add("MEDIUM");
    } else {
        probEl.classList.add("text-accent-green");
        riskEl.classList.add("LOW");
    }
    
    // Top Contributors list
    const contribList = document.getElementById("audit-contributor-list");
    contribList.innerHTML = "";
    
    tx.top_contributors.forEach(c => {
        const item = document.createElement("div");
        item.className = "contributor-item";
        
        const infClass = c.influence >= 0 ? "positive" : "negative";
        const infArrow = c.influence >= 0 ? "▲" : "▼";
        
        item.innerHTML = `
            <span class="contributor-feat">${c.feature}</span>
            <span class="contributor-label" title="${c.label}">${c.label}</span>
            <span class="contributor-weight ${infClass}">
                ${infArrow} ${Math.abs(c.influence).toFixed(3)}
            </span>
        `;
        contribList.appendChild(item);
    });
    
    // Show drawer
    drawer.classList.add("active");
}

async function takeAuditAction(action) {
    if (!state.selectedTransaction) return;
    
    const txnId = state.selectedTransaction.id;
    try {
        const res = await fetch(`${API_BASE}/api/transactions/${txnId}/action?action=${action}`, {
            method: "POST"
        });
        
        if (!res.ok) throw new Error("Failed to post audit resolution.");
        
        const data = await res.json();
        
        // Update local status in logs table and live feed if item exists
        // Table Update
        const tableRow = document.querySelector(`#transaction-table-body tr[data-txn-id="${txnId}"]`);
        if (tableRow) {
            const statusLabel = tableRow.querySelector(".table-status-pill");
            statusLabel.textContent = data.transaction.status;
            statusLabel.className = `table-status-pill ${data.transaction.status.toLowerCase()}`;
        }
        
        // Live Feed Item Update
        const feedItem = document.querySelector(`#live-transaction-feed div[data-txn-id="${txnId}"]`);
        if (feedItem) {
            // Reflect resolution in live feed status optionally
            if (action === "approve") {
                feedItem.classList.remove("flagged-fraud");
                feedItem.style.borderLeft = "none";
            }
        }
        
        // Update drawer status text
        const statusEl = document.getElementById("audit-status");
        statusEl.textContent = data.transaction.status;
        statusEl.className = "val font-semibold";
        if (data.transaction.status === "Approved") statusEl.classList.add("text-accent-green");
        else if (data.transaction.status === "Flagged") statusEl.classList.add("text-accent-red");
        else statusEl.classList.add("text-muted");
        
        state.selectedTransaction.status = data.transaction.status;
    } catch (err) {
        console.error(err);
    }
}

// --------------------------------------------------------------------------
// Retrain Model Trigger
// --------------------------------------------------------------------------
function setupRetrain() {
    const btn = document.getElementById("btn-retrain");
    btn.addEventListener("click", async () => {
        btn.disabled = true;
        const icon = btn.querySelector("i");
        icon.classList.add("animate-spin");
        btn.querySelector("span").textContent = "Training...";
        
        try {
            const res = await fetch(`${API_BASE}/api/train`, { method: "POST" });
            if (!res.ok) throw new Error("Model retraining failed.");
            
            const data = await res.json();
            state.metrics = data.metrics;
            
            // Reload displays
            loadSystemStatus();
            loadMetrics();
            triggerSandboxPrediction();
            fetchTransactions();
            
            alert("Model retrained successfully with current dataset distributions!");
        } catch (err) {
            console.error(err);
            alert("Failed to retrain model. Check console details.");
        } finally {
            btn.disabled = false;
            icon.classList.remove("animate-spin");
            btn.querySelector("span").textContent = "Retrain Model";
        }
    });
}

// --------------------------------------------------------------------------
// System status loading & metrics mapping
// --------------------------------------------------------------------------
async function loadSystemStatus() {
    try {
        const res = await fetch(`${API_BASE}/api/status`);
        if (res.ok) {
            const data = await res.json();
            document.getElementById("dataset-source-indicator").textContent = data.dataset_source;
        }
    } catch (err) {
        console.error("Status load failed", err);
    }
}

async function loadMetrics() {
    try {
        const res = await fetch(`${API_BASE}/api/metrics`);
        if (!res.ok) throw new Error("Failed fetching metrics.");
        
        const data = await res.json();
        
        // Set metrics elements
        document.getElementById("metrics-accuracy").textContent = `${(data.metrics.accuracy * 100).toFixed(1)}%`;
        document.getElementById("metrics-precision").textContent = `${(data.metrics.precision * 100).toFixed(1)}%`;
        document.getElementById("metrics-recall").textContent = `${(data.metrics.recall * 100).toFixed(1)}%`;
        document.getElementById("metrics-f1").textContent = `${(data.metrics.f1_score * 100).toFixed(1)}%`;
        
        // Confusion matrix values
        const cm = data.metrics.confusion_matrix;
        document.getElementById("cm-tn").querySelector(".cm-cell-val").textContent = cm[0][0];
        document.getElementById("cm-fp").querySelector(".cm-cell-val").textContent = cm[0][1];
        document.getElementById("cm-fn").querySelector(".cm-cell-val").textContent = cm[1][0];
        document.getElementById("cm-tp").querySelector(".cm-cell-val").textContent = cm[1][1];
        
        // Update feature importance charts
        renderFeatureImportanceChart(data.feature_importances);
    } catch (err) {
        console.error(err);
    }
}

// --------------------------------------------------------------------------
// Data Visualizations (Apache ECharts)
// --------------------------------------------------------------------------
function initCharts() {
    // 1. Live Risk Gauge
    const gaugeDom = document.getElementById("live-risk-gauge");
    state.charts.liveGauge = echarts.init(gaugeDom);
    updateLiveGauge(0);
    
    // Resize handler
    window.addEventListener("resize", () => {
        if (state.charts.liveGauge) state.charts.liveGauge.resize();
        if (state.charts.featureImportance) state.charts.featureImportance.resize();
    });
}

function updateLiveGauge(val) {
    if (!state.charts.liveGauge) return;
    
    const option = {
        series: [
            {
                type: 'gauge',
                center: ['50%', '60%'],
                startAngle: 180,
                endAngle: 0,
                min: 0,
                max: 100,
                splitNumber: 5,
                radius: '90%',
                itemStyle: {
                    color: val > 75 ? '#f43f5e' : (val > 35 ? '#f59e0b' : '#10b981')
                },
                progress: {
                    show: true,
                    width: 14
                },
                pointer: {
                    show: false
                },
                axisLine: {
                    lineStyle: {
                        width: 14,
                        color: [[1, '#1e1e26']]
                    }
                },
                axisTick: {
                    show: false
                },
                splitLine: {
                    show: false
                },
                axisLabel: {
                    show: false
                },
                detail: {
                    valueAnimation: true,
                    formatter: function (value) {
                        return '{value|' + value.toFixed(0) + '}{unit|%}';
                    },
                    rich: {
                        value: {
                            fontSize: 24,
                            fontWeight: '800',
                            fontFamily: 'JetBrains Mono',
                            color: '#fafafa'
                        },
                        unit: {
                            fontSize: 12,
                            color: '#71717a',
                            padding: [0, 0, 8, 4]
                        }
                    },
                    offsetCenter: [0, '10%']
                },
                data: [
                    {
                        value: val
                    }
                ]
            }
        ]
    };
    
    state.charts.liveGauge.setOption(option);
}

function renderFeatureImportanceChart(importances) {
    const chartDom = document.getElementById("chart-feature-importance");
    if (!chartDom) return;
    
    state.charts.featureImportance = echarts.init(chartDom);
    
    // Reverse sorting for vertical bar chart rendering correctly (bottom-to-top)
    const reversed = [...importances].reverse();
    const categories = reversed.map(x => x.feature);
    const labels = reversed.map(x => x.label);
    const data = reversed.map(x => x.importance);
    
    const option = {
        grid: {
            top: '3%',
            left: '3%',
            right: '8%',
            bottom: '3%',
            containLabel: true
        },
        xAxis: {
            type: 'value',
            splitLine: {
                lineStyle: {
                    color: '#1e1e26'
                }
            },
            axisLabel: {
                fontFamily: 'Outfit',
                color: '#71717a'
            }
        },
        yAxis: {
            type: 'category',
            data: categories,
            axisLine: {
                lineStyle: {
                    color: '#1e1e26'
                }
            },
            axisLabel: {
                fontFamily: 'JetBrains Mono',
                fontWeight: 'bold',
                color: '#fafafa',
                formatter: function (value, index) {
                    // Show short label
                    return value;
                }
            }
        },
        tooltip: {
            trigger: 'axis',
            axisPointer: {
                type: 'shadow'
            },
            backgroundColor: '#0c0c0f',
            borderColor: '#1e1e26',
            borderWidth: 1,
            textStyle: {
                color: '#fafafa',
                fontFamily: 'Outfit'
            },
            formatter: function (params) {
                const item = reversed[params[0].dataIndex];
                return `<div style="font-family: Outfit;">
                    <b style="font-family: JetBrains Mono;">${item.feature}</b>: ${item.label}<br/>
                    Importance weight: <b>${item.importance.toFixed(2)}%</b>
                </div>`;
            }
        },
        series: [
            {
                type: 'bar',
                data: data,
                itemStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                        { offset: 0, color: 'rgba(59, 130, 246, 0.4)' },
                        { offset: 1, color: '#3b82f6' }
                    ]),
                    borderRadius: [0, 4, 4, 0]
                },
                barWidth: '60%'
            }
        ]
    };
    
    state.charts.featureImportance.setOption(option);
}

// --------------------------------------------------------------------------
// Helper Functions
// --------------------------------------------------------------------------
function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}
