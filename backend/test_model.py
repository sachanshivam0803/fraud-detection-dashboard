from model_manager import ModelManager

print("Initializing ModelManager...")
manager = ModelManager()

print("Training or loading model...")
manager.train_or_load()

print("Metrics:")
print(manager.metrics)

print("\nTop 5 feature importances:")
for item in manager.feature_importances[:5]:
    print(f"  {item['feature']} ({item['label']}): {item['importance']:.2f}%")

# Test prediction
test_sample = {f"V{i}": 0.0 for i in range(1, 29)}
test_sample["V14"] = -5.0 # Anomalous V14
test_sample["V17"] = 4.0  # Anomalous V17
test_sample["Time"] = 1000.0
test_sample["Amount"] = 999.0

print("\nRunning a test prediction (High Risk Input):")
res = manager.predict(test_sample)
print("Result:")
print(f"  Probability: {res['fraud_probability']:.4f}")
print(f"  Risk Level: {res['risk_level']}")
print("  Top Contributors:")
for c in res['top_contributors']:
    print(f"    {c['feature']} (value={c['value']:.2f}, influence={c['influence']:.4f})")
