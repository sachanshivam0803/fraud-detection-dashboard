import numpy as np
import tensorflow as tf
from tensorflow.keras.models import load_model
import os
import json
import math
import random
import csv


class ModelManager:
    def __init__(self):
        self.model_path = os.path.join(os.path.dirname(__file__), "model_parameters.json")
        self.keras_model_path = os.path.join(os.path.dirname(__file__), "model.keras")
        self.model: tf.keras.Model | None = None
        self.scaler = None
        
        # Neural Network Layer Weights & Biases placeholders
        self.W1 = None
        self.b1 = None
        self.W2 = None
        self.b2 = None
        self.W3 = None
        self.b3 = None
        
        self.means = []
        self.stds = []
        self.metrics = {}
        self.feature_importances = []
        
        # Human-readable mapping for abstract PCA features V1-V28
        self.feature_mappings = {
            "Time": "Seconds elapsed since first transaction",
            "Amount": "Transaction amount in USD",
            "V1": "Transaction frequency (24h)",
            "V2": "Distance from billing address",
            "V3": "Merchant risk score",
            "V4": "Device velocity anomaly",
            "V5": "Shipping-billing address match",
            "V6": "IP address geodistance",
            "V7": "Transaction time-of-day risk",
            "V8": "Card present status",
            "V9": "Average transaction amount ratio",
            "V10": "MOTO (Mail Order/Telephone) flag",
            "V11": "Country risk coefficient",
            "V12": "High-risk merchant category match",
            "V13": "CVV validation failure history",
            "V14": "Velocity of card attempts (1h)",
            "V15": "Billing zip code risk factor",
            "V16": "Declined transaction count (24h)",
            "V17": "Credit limit utilization ratio",
            "V18": "Recent password change flag",
            "V19": "Browser/Device footprint trust score",
            "V20": "Atypical transaction category",
            "V21": "ATM withdrawal patterns",
            "V22": "Online shopping frequency spike",
            "V23": "Currency conversion risk",
            "V24": "Peer-to-peer transfer velocity",
            "V25": "New device registration age",
            "V26": "VPN or proxy connection usage",
            "V27": "User age and spending match",
            "V28": "Recent account recovery attempts"
        }

    def get_dataset_path(self):
        user_downloads = os.path.expanduser(os.path.join("~", "Downloads"))
        local_path = os.path.join(user_downloads, "creditcard.csv")
        if os.path.exists(local_path):
            return local_path
        
        return None

    def generate_synthetic_data(self, num_rows=5000):
        print("Dataset not found. Generating synthetic fraud detection dataset...")
        random.seed(42)
        data = []
        for _ in range(num_rows):
            is_fraud = random.random() < 0.005  # 0.5% fraud rate
            
            # V1-V28
            v = []
            for j in range(1, 29):
                # If fraud, shift V14 (low), V17 (high), V12 (low)
                if is_fraud and j in [14, 12]:
                    v.append(random.normalvariate(-4.0, 1.5))
                elif is_fraud and j == 17:
                    v.append(random.normalvariate(3.0, 1.0))
                else:
                    v.append(random.normalvariate(0.0, 1.0))
            
            time_val = random.uniform(0, 172800)
            amount_val = random.expovariate(1.0 / 88.0) if not is_fraud else random.uniform(200, 1500)
            label = 1 if is_fraud else 0
            
            row = [time_val] + v + [amount_val, label]
            data.append(row)
            
        return data

    def load_csv_data(self, path, max_rows=50000):
        print(f"Reading dataset from: {path} (max {max_rows} rows)")
        data = []
        fraud_data = []
        non_fraud_data = []
        
        with open(path, mode='r', encoding='utf-8') as f:
            reader = csv.reader(f)
            header = next(reader) # skip header
            
            for row in reader:
                if not row:
                    continue
                try:
                    # Time, V1-V28, Amount, Class
                    parsed_row = [float(x) for x in row]
                    label = int(parsed_row[-1])
                    if label == 1:
                        fraud_data.append(parsed_row)
                    else:
                        non_fraud_data.append(parsed_row)
                except ValueError:
                    continue
                    
        # Balance reading: keep all fraud cases, sample non-fraud
        print(f"Loaded {len(fraud_data)} fraud and {len(non_fraud_data)} non-fraud rows from CSV.")
        
        # Sample non-fraud to match max_rows
        target_non_fraud = min(max_rows - len(fraud_data), len(non_fraud_data))
        if target_non_fraud > 0:
            random.seed(42)
            sampled_non_fraud = random.sample(non_fraud_data, target_non_fraud)
        else:
            sampled_non_fraud = non_fraud_data[:max_rows]
            
        data = fraud_data + sampled_non_fraud
        random.shuffle(data)
        return data

    def train_or_load(self, force_train=False):
        if not force_train and os.path.exists(self.model_path) and os.path.exists(self.keras_model_path):
            try:
                print("Loading existing TensorFlow model and parameters...")
                with open(self.model_path, 'r') as f:
                    params = json.load(f)
                self.means = params["means"]
                self.stds = params["stds"]
                self.metrics = params["metrics"]
                
                
                self.model = load_model(self.keras_model_path)
                self.scaler = self
                self.calculate_importances()
                return
            except Exception as e:
                print(f"Error loading cached parameters, retraining: {e}")

        # Load dataset
        csv_path = self.get_dataset_path()
        if csv_path:
            try:
                data = self.load_csv_data(csv_path)
                dataset_source = "creditcard.csv (Downloads)"
            except Exception as e:
                print(f"Error reading CSV: {e}")
                data = self.generate_synthetic_data()
                dataset_source = "Synthetic Generator"
        else:
            data = self.generate_synthetic_data()
            dataset_source = "Synthetic Generator"

        # Separate features and labels
        X = np.array([row[:-1] for row in data], dtype=np.float32)
        y = np.array([int(row[-1]) for row in data], dtype=np.float32)
        num_features = X.shape[1]
        num_samples = X.shape[0]
        
        # Split train/test (80/20)
        split_idx = int(num_samples * 0.8)
        X_train, X_test = X[:split_idx], X[split_idx:]
        y_train, y_test = y[:split_idx], y[split_idx:]
        
        # Calculate scaling metrics (means and stds)
        self.means = np.mean(X_train, axis=0).tolist()
        self.stds = np.std(X_train, axis=0)
        # Handle zero standard deviation
        self.stds[self.stds == 0.0] = 1.0
        self.stds = self.stds.tolist()
            
        # Scale training and test data
        X_train_scaled = (X_train - self.means) / self.stds
        X_test_scaled = (X_test - self.means) / self.stds

        # Apply Random Oversampling (ROS) to train data
        fraud_indices = np.where(y_train == 1.0)[0]
        non_fraud_indices = np.where(y_train == 0.0)[0]
        
        print(f"Before oversampling: {len(fraud_indices)} fraud cases, {len(non_fraud_indices)} normal cases.")
        
        if len(fraud_indices) > 0 and len(fraud_indices) < len(non_fraud_indices):
            # Duplicate fraud rows to balance
            oversampled_X = X_train_scaled[non_fraud_indices].tolist()
            oversampled_y = [0.0] * len(non_fraud_indices)
            
            # Replicate fraud cases
            num_to_add = len(non_fraud_indices)
            for _ in range(num_to_add):
                idx = random.choice(fraud_indices)
                oversampled_X.append(X_train_scaled[idx].tolist())
                oversampled_y.append(1.0)
                
            X_train_res = np.array(oversampled_X, dtype=np.float32)
            y_train_res = np.array(oversampled_y, dtype=np.float32)
        else:
            X_train_res = X_train_scaled
            y_train_res = y_train
            
        print(f"After oversampling: {int(np.sum(y_train_res))} fraud cases, {int(len(y_train_res) - np.sum(y_train_res))} normal cases.")

        # Train deep learning model using TensorFlow / Keras
        print("Training TensorFlow Sequential model...")
        import tensorflow as tf
        from tensorflow.keras.models import Sequential
        from tensorflow.keras.layers import Dense, Dropout, Input
        
        model = Sequential([
            Input(shape=(num_features,)),
            Dense(32, activation='relu'),
            Dropout(0.2),
            Dense(16, activation='relu'),
            Dense(1, activation='sigmoid')
        ])
        
        model.compile(optimizer=tf.keras.optimizers.Adam(learning_rate=0.001),
                      loss='binary_crossentropy',
                      metrics=['accuracy'])
        
        model.fit(X_train_res, y_train_res, epochs=15, batch_size=128, verbose="progress_bar")
        self.model = model

        # Evaluate on test set
        y_preds_prob = self.model.predict(X_test_scaled).flatten()
        y_preds = (y_preds_prob >= 0.5).astype(np.int32)
        
        tp, fp, tn, fn = 0, 0, 0, 0
        for i in range(len(y_test)):
            yi = int(y_test[i])
            pred = int(y_preds[i])
            
            if yi == 1 and pred == 1:
                tp += 1
            elif yi == 0 and pred == 1:
                fp += 1
            elif yi == 0 and pred == 0:
                tn += 1
            elif yi == 1 and pred == 0:
                fn += 1

        accuracy = float((tp + tn) / len(y_test)) if len(y_test) > 0 else 1.0
        precision = float(tp / (tp + fp)) if (tp + fp) > 0 else 0.0
        recall = float(tp / (tp + fn)) if (tp + fn) > 0 else 0.0
        f1_score = float(2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
        
        self.metrics = {
            "accuracy": accuracy,
            "precision": precision,
            "recall": recall,
            "f1_score": f1_score,
            "confusion_matrix": [[tn, fp], [fn, tp]],
            "dataset_source": dataset_source,
            "dataset_rows": len(data)
        }
        
        # Save metrics and parameters
        params = {
            "means": self.means,
            "stds": self.stds,
            "metrics": self.metrics
        }
        with open(self.model_path, 'w') as f:
            json.dump(params, f, indent=4)
            
        # Save Keras model
        self.model.save(self.keras_model_path)
            
        self.scaler = self
        self.calculate_importances()
        print("Model training complete. Metrics:", self.metrics)

    def calculate_importances(self):
        # Neural Network input-to-hidden connections proxy for feature importance
        import numpy as np
        if self.model is None:
            return
            
        w1_weights = self.model.layers[0].get_weights()[0] # shape (num_features, hidden_units)
        abs_weights = np.sum(np.abs(w1_weights), axis=1)
        total = float(np.sum(abs_weights))
        if total == 0:
            total = 1.0
            
        features = ["Time"] + [f"V{i}" for i in range(1, 29)] + ["Amount"]
        self.feature_importances = [
            {
                "feature": feat,
                "label": self.feature_mappings.get(feat, feat),
                "importance": float((abs_weights[i] / total) * 100)
            } for i, feat in enumerate(features)
        ]
        self.feature_importances.sort(key=lambda x: x["importance"], reverse=True)

    def predict(self, feature_dict):
        if self.model is None:
            raise Exception("Model is not trained.")
            
        features = ["Time"] + [f"V{i}" for i in range(1, 29)] + ["Amount"]
        values = []
        for f in features:
            values.append(float(feature_dict.get(f, 0.0)))
            
        # Scale features
        scaled_values = [(values[i] - self.means[i]) / self.stds[i] for i in range(len(features))]
        
        # Compute prediction using TF model
        import numpy as np
        input_arr = np.array([scaled_values], dtype=np.float32)
        prob = float(self.model.predict(input_arr, verbose="silent")[0][0])
        
        # Determine risk classification
        risk = "Low"
        if prob > 0.75:
            risk = "High"
        elif prob > 0.35:
            risk = "Medium"
            
        # Top contributing features based on absolute product of weight proxy and scaled input
        w1_weights = self.model.layers[0].get_weights()[0] # shape (num_features, hidden_units)
        # Sum of connection weights for each input feature to represent general directional influence
        w1_sums = np.sum(w1_weights, axis=1)
        
        contributions = []
        for i, feat in enumerate(features):
            influence = float(scaled_values[i] * w1_sums[i])
            contributions.append({
                "feature": feat,
                "label": self.feature_mappings.get(feat, feat),
                "value": float(values[i]),
                "influence": influence
            })
            
        # Sort contributions by absolute influence
        contributions.sort(key=lambda x: abs(x["influence"]), reverse=True)
        
        return {
            "fraud_probability": prob,
            "risk_level": risk,
            "top_contributors": contributions[:5]
        }
