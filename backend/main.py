import time
import random
import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Dict, Any, List

from model_manager import ModelManager

app = FastAPI(title="Credit Card Fraud Detection API")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Model Manager
manager = ModelManager()

# Preloaded transaction samples for the inspector
transactions_cache = []
merchants = [
    {"name": "Amazon US Store", "category": "Retail & Shopping", "base_risk": 0.02},
    {"name": "Walmart Supercenter", "category": "Retail & Shopping", "base_risk": 0.01},
    {"name": "Uber Technologies", "category": "Travel & Transport", "base_risk": 0.05},
    {"name": "Netflix Inc.", "category": "Entertainment", "base_risk": 0.01},
    {"name": "Shell Gas Station", "category": "Travel & Transport", "base_risk": 0.04},
    {"name": "Steam Games", "category": "Entertainment", "base_risk": 0.08},
    {"name": "Apple Store Online", "category": "Retail & Shopping", "base_risk": 0.15},
    {"name": "Starbucks Coffee", "category": "Food & Dining", "base_risk": 0.01},
    {"name": "Zelle Transfer Service", "category": "Cash & P2P Transfer", "base_risk": 0.25},
    {"name": "Coinbase Exchange", "category": "Cash & P2P Transfer", "base_risk": 0.40},
    {"name": "Electronics Hub UK", "category": "Retail & Shopping", "base_risk": 0.35},
    {"name": "Grand Resort & Casino", "category": "Entertainment", "base_risk": 0.45},
    {"name": "Local Convenience Store", "category": "Food & Dining", "base_risk": 0.02},
    {"name": "Unknown Luxury Boutique", "category": "Retail & Shopping", "base_risk": 0.38}
]

@app.on_event("startup")
def startup_event():
    print("FastAPI server starting up...")
    manager.train_or_load()
    generate_initial_transactions()

def generate_initial_transactions():
    """Generate mock transactions that align with the dataset distributions."""
    global transactions_cache
    random.seed(42)
    
    # Try to load some from creditcard.csv if it exists
    csv_path = manager.get_dataset_path()
    loaded_from_csv = False
    if csv_path:
        try:
            df = pd = manager.generate_synthetic_data(num_rows=200) # Fast load sample
            # Actually, let's just generate highly realistic mock records matching the statistical properties
            # to provide rich metadata (Merchant Name, Category, Cardholder, Location) which the raw CSV doesn't contain.
            pass
        except Exception as e:
            print(f"Failed loading table from csv: {e}")
            
    # Generate 150 realistic transactions with full context
    for i in range(150):
        # Determine if this transaction is fraudulent
        is_fraud = random.random() < 0.04 # 4% rate in UI for interesting data
        
        # Select merchant
        if is_fraud:
            # high-risk merchant
            high_risk_merchants = [m for m in merchants if m["base_risk"] >= 0.15]
            merchant = random.choice(high_risk_merchants)
            amount = round(random.uniform(150.0, 1800.0), 2)
        else:
            merchant = random.choice(merchants)
            amount = round(random.expovariate(1.0 / 45.0) + 5.0, 2)
            
        time_sec = random.uniform(0, 172800)
        
        # Generate V1-V28
        v_dict = {}
        for j in range(1, 29):
            # If fraud, shift key features V14, V17, V12 to anomalous distributions
            if is_fraud and j in [14, 17, 12]:
                v_dict[f"V{j}"] = float(random.normalvariate(-3.0, 1.5) if j != 17 else random.normalvariate(2.5, 1.0))
            else:
                v_dict[f"V{j}"] = float(random.normalvariate(0.0, 1.0))
                
        # Card details
        card_types = ["Visa Infinite", "Mastercard World Elite", "Amex Gold", "Visa Gold"]
        card_last4 = f"{random.randint(1000, 9999)}"
        card_type = random.choice(card_types)
        
        cardholder = f"User_{random.randint(100, 999)}"
        
        # Predict using model
        feature_input = {**v_dict, "Time": time_sec, "Amount": amount}
        pred = manager.predict(feature_input)
        
        tx = {
            "id": f"TXN-{100000 + i}",
            "time": time_sec,
            "timestamp_formatted": format_time(time_sec),
            "amount": amount,
            "merchant": merchant["name"],
            "category": merchant["category"],
            "card_type": card_type,
            "card_last4": card_last4,
            "cardholder": cardholder,
            "fraud_probability": pred["fraud_probability"],
            "risk_level": pred["risk_level"],
            "top_contributors": pred["top_contributors"],
            "status": "Flagged" if pred["fraud_probability"] > 0.75 else "Approved",
            "features": v_dict
        }
        transactions_cache.append(tx)
        
    # Sort by ID descending
    transactions_cache.sort(key=lambda x: x["id"], reverse=True)

def format_time(seconds: float) -> str:
    """Format Time (seconds) into relative Day + Time format."""
    total_hours = seconds / 3600.0
    day = int(total_hours / 24) + 1
    hour = int(total_hours % 24)
    minute = int((seconds % 3600) / 60)
    return f"Day {day}, {hour:02d}:{minute:02d}"

class PredictionRequest(BaseModel):
    Time: float
    Amount: float
    features: Dict[str, float]

@app.get("/api/status")
def get_status():
    return {
        "status": "healthy",
        "model_loaded": manager.model is not None,
        "scaler_loaded": manager.scaler is not None,
        "dataset_source": manager.metrics.get("dataset_source", "None"),
        "timestamp": time.time()
    }

@app.post("/api/predict")
def predict_transaction(req: PredictionRequest):
    if not manager.model:
        raise HTTPException(status_code=503, detail="Model is not trained or loaded.")
    
    # Combine inputs
    feature_dict = {**req.features, "Time": req.Time, "Amount": req.Amount}
    try:
        prediction = manager.predict(feature_dict)
        return prediction
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/transactions")
def get_transactions(limit: int = 50, offset: int = 0, category: str | None = None, risk: str | None = None):
    filtered = transactions_cache
    
    if category and category != "All":
        filtered = [t for t in filtered if t["category"] == category]
    if risk and risk != "All":
        filtered = [t for t in filtered if t["risk_level"] == risk]
        
    paginated = filtered[offset : offset + limit]
    return {
        "total": len(filtered),
        "count": len(paginated),
        "transactions": paginated
    }

@app.post("/api/transactions/{txn_id}/action")
def take_action(txn_id: str, action: str):
    """Handle custom actions like Approve / Reject / Flag on a transaction."""
    global transactions_cache
    for tx in transactions_cache:
        if tx["id"] == txn_id:
            if action == "approve":
                tx["status"] = "Approved"
            elif action == "reject":
                tx["status"] = "Rejected"
            elif action == "flag":
                tx["status"] = "Flagged"
            return {"success": True, "transaction": tx}
            
    raise HTTPException(status_code=404, detail="Transaction not found")

@app.get("/api/simulate")
def simulate_new_transaction():
    """Generates a random new incoming transaction and classifies it in real-time."""
    is_fraud = random.random() < 0.12 # higher rate in simulator for interactive demonstration
    
    if is_fraud:
        merchant = random.choice([m for m in merchants if m["base_risk"] >= 0.15])
        amount = round(random.uniform(200.0, 3500.0), 2)
    else:
        merchant = random.choice(merchants)
        amount = round(random.expovariate(1.0 / 55.0) + 4.0, 2)
        
    time_sec = random.uniform(0, 172800)
    
    v_dict = {}
    for j in range(1, 29):
        if is_fraud and j in [14, 17, 12, 10]:
            v_dict[f"V{j}"] = float(random.normalvariate(-4.0, 1.2) if j in [14, 12] else random.normalvariate(3.0, 0.8))
        else:
            v_dict[f"V{j}"] = float(random.normalvariate(0.0, 1.0))
            
    card_types = ["Visa Infinite", "Mastercard World Elite", "Amex Gold", "Visa Gold"]
    card_last4 = f"{random.randint(1000, 9999)}"
    card_type = random.choice(card_types)
    cardholder = f"User_{random.randint(100, 999)}"
    
    feature_input = {**v_dict, "Time": time_sec, "Amount": amount}
    pred = manager.predict(feature_input)
    
    # Generate random transaction ID
    txn_id = f"TXN-{random.randint(100150, 999999)}"
    
    txn = {
        "id": txn_id,
        "time": time_sec,
        "timestamp_formatted": format_time(time_sec),
        "amount": amount,
        "merchant": merchant["name"],
        "category": merchant["category"],
        "card_type": card_type,
        "card_last4": card_last4,
        "cardholder": cardholder,
        "fraud_probability": pred["fraud_probability"],
        "risk_level": pred["risk_level"],
        "top_contributors": pred["top_contributors"],
        "status": "Flagged" if pred["fraud_probability"] > 0.75 else "Approved",
        "features": v_dict
    }
    
    # Add to top of cache
    transactions_cache.insert(0, txn)
    if len(transactions_cache) > 500:
        transactions_cache.pop()
        
    return txn

@app.get("/api/metrics")
def get_metrics():
    return {
        "metrics": manager.metrics,
        "feature_importances": manager.feature_importances[:12] # return top 12 features
    }

@app.post("/api/train")
def train_model():
    try:
        manager.train_or_load(force_train=True)
        return {"success": True, "metrics": manager.metrics}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Mount static dashboard files
static_dir = os.path.join(os.path.dirname(__file__), "static")
app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

