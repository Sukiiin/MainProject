# 🚗 Bangalore Traffic Buddy

Bangalore Traffic Buddy is a comprehensive, real-time traffic analysis and intelligent route planning application designed specifically to navigate the dynamic and often challenging traffic conditions of Bangalore. 

Combining a robust React/Vite frontend with a high-performance Python/FastAPI predictive backend, the application not only provides live congestion data but actively learns from traffic patterns to forecast conditions and suggest the most efficient, time-saving routes.

---

## ✨ Key Features

- **Real-Time Traffic Analysis:** Live congestion monitoring and visualization on an interactive map.
- **Predictive Intelligence:** A custom Python-based ML Engine (Traffic Prediction Engine) forecasting traffic flows to proactively optimize routes.
- **AI-Powered Route Recommendations:** Smart route suggestions dynamically adjusting based on both current and predicted conditions.
- **Side-by-Side Route Comparison:** Evaluate multiple route alternatives concurrently to choose the best option.
- **Interactive Map Visualization:** Powered by Leaflet to render traffic overlays, routes, and geographic features seamlessly.
- **Modern User Interface:** A clean, responsive, and accessible UI crafted with React, shadcn/ui, and Tailwind CSS.

---

## 🛠️ Tech Stack

### Frontend (Web App)
- **Framework:** React 18 with Vite
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **Components:** shadcn/ui
- **Maps:** Leaflet & React-Leaflet
- **Backend-as-a-Service:** Supabase (Auth, Database, Edge Functions)

### Backend (Traffic Prediction Engine)
- **Framework:** FastAPI
- **Language:** Python
- **Machine Learning:** PyTorch / Scikit-learn (LSTM / Spatio-Temporal Graph Neural Networks)
- **Data Processing:** NumPy, Pandas

---

## 🚀 How to Run

This project consists of a React/Vite frontend and a Python/FastAPI backend. Follow these instructions to get both running simultaneously on your local machine. You will need two separate terminal windows.

### 1. Running the Backend (Traffic Prediction Engine)

The backend provides the traffic prediction models and serves the API.

**Step 1: Open a terminal and navigate to the backend directory**
```bash
cd traffic-prediction-engine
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

### 2. Running the Frontend (React Web App)

The frontend is the main user interface built with React and Vite.

**Step 1: Open a *new* terminal window and navigate to the project root**
```bash
# Ensure you are in the root directory (bangalore-traffic-buddy)
```

**Step 2: Install dependencies (if you haven't already)**
```bash
npm install
```
*(Since there is a `bun.lockb` file in the project, you can also use `bun install` if you prefer using Bun).*

**Step 3: Set up Environment Variables**
Create a `.env` file at the root of the project with your Supabase credentials:
```env
VITE_SUPABASE_URL=<your_supabase_url>
VITE_SUPABASE_ANON_KEY=<your_supabase_anon_key>
```

**Step 4: Start the development server**
```bash
npm run dev
```
*(Or `bun run dev`)*

The terminal will provide a local URL (typically `http://localhost:8080` or `http://localhost:5173`). Open that URL in your browser to view the application!

---

## 💻 Available Scripts

In the root directory, you can run:

| Command | Description |
|---|---|
| `npm run dev` | Start the frontend development server |
| `npm run build` | Build the frontend for production |
| `npm run preview` | Preview the production build |
| `npm run lint` | Lint the codebase |

## 🔗 Supabase CLI Commands
If you are modifying the database or edge functions locally:
```bash
supabase login
supabase init
supabase link --project-ref azmvaepuqtrudaxyeayd
```
