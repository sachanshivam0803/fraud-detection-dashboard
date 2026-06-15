# Apex Sentinel: Real-Time Credit Card Fraud Detection Engine

Apex Sentinel is a high-performance, interactive machine learning fraud detection terminal and dashboard. It combines a deep learning classification engine built on **FastAPI** and **TensorFlow** with a premium web-based management console. 

The dashboard enables fraud analysts to monitor transaction streams in real-time, inspect details in a slide-out investigation drawer, test model sensitivities in an interactive features sandbox, and review model performance analytics (confusion matrix, feature importances).

---

## 🚀 Key Features

*   **Real-Time Ingestion Feed**: Simulate live transaction streams evaluated by the active deep learning model in real-time. Features interactive controls to pause/start streams and manually inject transactions.
*   **Model Feature Sandbox**: Directly manipulate transaction metadata (amount, time) and engineered PCA features (grouped by category: Behavior Anomaly, Device/IP, Location/ID, Velocity) to see the model's prediction and top 5 risk contributors dynamically update.
*   **Analytics Terminal**: View model KPIs (Accuracy, Precision, Recall, F1-Score), explore an interactive **Apache ECharts** distribution of feature importances, and view a visual representation of the confusion matrix.
*   **Transaction Log & Audit**: Browse, search, filter, and paginate historical evaluations. Audit transactions in a detail-rich slide-out panel and take action (Approve, Reject, Flag).
*   **Intelligent Backend**: FastAPI backend automatically detects and loads the Kaggle `creditcard.csv` dataset from local Downloads, applies standard scaling and Random Oversampling (ROS) to handle extreme class imbalances, and trains/saves a TensorFlow Sequential Deep Neural Network. If no dataset is found, it automatically spawns a synthetic generator matching the distribution of key fraud signals.

---

## 🛠️ Architecture & Tech Stack

```mermaid
graph TD
    subgraph Frontend [Static Dashboard Console]
        HTML[index.html] --> CSS[style.css]
        HTML --> JS[app.js]
        JS --> ECharts[Apache ECharts]
        JS --> Lucide[Lucide Icons]
    end

    subgraph Backend [FastAPI Application]
        API[FastAPI Router - main.py]
        MM[Model Manager - model_manager.py]
        TF[TensorFlow / Keras DNN]
        Scaler[Standard Scaler]
    end

    subgraph Data [Data Layer]
        CSV[creditcard.csv / Downloads] -->|Optional| MM
        Synth[Synthetic Generator] -->|Fallback| MM
    end

    JS -->|HTTP GET/POST| API
    API --> MM
    MM --> TF
    MM --> Scaler
```

*   **Core Logic**: Python 3.11, FastAPI, Pydantic
*   **Deep Learning**: TensorFlow 2.x, Keras 3.x, NumPy, scikit-learn
*   **Console Frontend**: Vanilla HTML5, CSS3, ES6 JavaScript, Google Fonts (Outfit, JetBrains Mono)
*   **Visualization**: Apache ECharts, Lucide Icons
*   **Deployment & Containerization**: Docker, Render Blueprints (`render.yaml`)

---

## 📁 Repository Structure

```text
├── .vscode/               # Workspace configuration
├── backend/
│   ├── static/            # Frontend assets
│   │   ├── app.js         # Frontend controller and API integration
│   │   ├── index.html     # Main dashboard interface
│   │   └── style.css      # Custom dark-mode terminal layout
│   ├── main.py            # FastAPI entrypoint and routes
│   ├── model.keras        # Saved TensorFlow Sequential model
│   ├── model_manager.py   # Dataset handling, pre-processing, ROS, training, and scaling
│   ├── model_parameters.json # Scaler parameters (means, stds) and evaluation metrics
│   ├── requirements.txt   # Python project dependencies
│   └── test_model.py      # Standalone testing script for model loading and prediction
├── Dockerfile             # Multi-stage Docker container build script
├── render.yaml            # Render blueprint for zero-config deployment
└── README.md              # Project documentation
```

---

## ⚙️ Getting Started

### Prerequisites
*   Python 3.11+
*   pip

### Installation
1.  **Clone the repository**:
    ```bash
    git clone https://github.com/sachanshivam0803/fraud-detection-dashboard.git
    cd fraud-detection-dashboard
    ```

2.  **Create a Virtual Environment**:
    ```bash
    python -m venv venv
    # Activate on Windows:
    .\venv\Scripts\activate
    # Activate on macOS/Linux:
    source venv/bin/activate
    ```

3.  **Install Dependencies**:
    ```bash
    pip install -r backend/requirements.txt
    ```

### Running the Application Locally
To start the FastAPI web server locally:

```bash
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

*   Open your browser and navigate to **`http://127.0.0.1:8000`** to view the live dashboard console.
*   Access the interactive API documentation (Swagger UI) at **`http://127.0.0.1:8000/docs`**.

---

## 🧠 Dataset & Model Details

### Integration with Kaggle Dataset
By default, the server will scan your `~/Downloads` folder for the Kaggle [Credit Card Fraud Detection dataset](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) named **`creditcard.csv`**. 
*   If found: The model manager parses and samples the dataset (handling the severe imbalance via Random Oversampling to balance benign and fraudulent training cases).
*   If missing: The model manager generates a rich synthetic transaction matrix ($5,000$ cases, $0.5\%$ fraud baseline) where key features like `V12`, `V14`, and `V17` are shifted mathematically to mimic typical transaction anomalies.

### Deep Learning Model Architecture
A TensorFlow Sequential model is compiled with the following architecture:
1.  **Input Layer**: 30 dimensions (Time, V1-V28, Amount)
2.  **Dense Layer 1**: 32 units, ReLU activation
3.  **Dropout**: 20% rate (to prevent overfitting)
4.  **Dense Layer 2**: 16 units, ReLU activation
5.  **Output Layer**: 1 unit, Sigmoid activation (outputs fraud probability score)

*Model weights are stored in `backend/model.keras` and scaler profiles in `backend/model_parameters.json` for persistent operations.*

---

## 🐳 Docker Deployment

The application is containerized for easy and uniform deployment.

1.  **Build the Docker Image**:
    ```bash
    docker build -t fraud-detection-dashboard .
    ```

2.  **Run the Container**:
    ```bash
    docker run -p 8000:8000 --name sentinel-console fraud-detection-dashboard
    ```

3.  **Access**: Navigate to `http://localhost:8000` in your browser.

---

## 🌐 Cloud Deployment (Render Blueprint)

This project contains a `render.yaml` configuration for quick deployment on Render via Blueprints:

1.  Push the project to your GitHub repository.
2.  Connect your GitHub account to Render.
3.  Create a new **Blueprint Route** on Render and select this repository.
4.  Render will parse the `render.yaml` and provision a Dockerized Web Service automatically.

*Note: The free tier of Render might experience memory pressure when initializing TensorFlow compilation. If startup fails, adjust the Render instance type or trigger a manual clean reboot.*
