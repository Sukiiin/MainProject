# How to Run Bangalore Traffic Buddy

This project consists of a React/Vite frontend and a Python/FastAPI backend (Traffic Prediction Engine). 

Follow these instructions to get both running simultaneously on your local machine. You will need two separate terminal windows.

## 1. Running the Backend (Traffic Prediction Engine)

The backend provides the traffic prediction models and serves the API.

**Step 1: Open a terminal and navigate to the backend directory**
```bash
cd "/Users/sukin/Downloads/bangalore-traffic-buddy-main 2/traffic-prediction-engine"
```

**Step 2: Activate the virtual environment**
```bash
source venv/bin/activate
```
*(Note: If you are setting this up for the very first time and `venv` doesn't exist, you should run `python3 -m venv venv` and then `pip install -r requirements.txt` first.)*

**Step 3: Start the backend server**
```bash
uvicorn api.server:app --host 0.0.0.0 --port 8000
```
*(Alternatively, you can just run `python api/server.py`)*

The backend API will now be running at `http://localhost:8000`. 

> **Note:** If you visit `http://localhost:8000/` in your browser, you will see a `{"detail":"Not Found"}` or `404 Not Found` error. This is **expected and correct**! The backend only exposes specific API endpoints, it does not have a homepage. 

To verify the backend is running properly, you can visit:
- **Health Check:** `http://localhost:8000/health` (should return `{"status":"ok"}`)
- **API Documentation:** `http://localhost:8000/docs`

---

## 2. Running the Frontend (React Web App)

The frontend is the main user interface built with React and Vite.

**Step 1: Open a *new* terminal window and navigate to the project root**
```bash
cd "/Users/sukin/Downloads/bangalore-traffic-buddy-main 2"
```

**Step 2: Install dependencies (if you haven't already)**
```bash
npm install
```
*(Since there is a `bun.lockb` file in the project, you can also use `bun install` if you prefer using Bun).*

**Step 3: Start the development server**
```bash
npm run dev
```
*(Or `bun run dev`)*

The terminal will provide a local URL (typically `http://localhost:8080` or `http://localhost:5173`). Open that URL in your browser to view the application!
