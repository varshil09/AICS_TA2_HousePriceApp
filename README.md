# Ames House Price Predictor — Secure ML & Real Estate Analytics

**Course:** M.Sc. Computer Science — Semester 1 (AI in Cybersecurity)  
**Team:** Varshil, Vikram & Mandeep  
**Repository:** https://github.com/varshil09/AICS_TA2_HousePriceApp  
**Presentation:** [Ames_House_Price_Predictor.pptx](./Ames_House_Price_Predictor.pptx)

---

## Overview

An end-to-end **Machine Learning web application** that predicts residential house prices on the Ames Housing Dataset using **Ridge Regression (L2 Regularization)** and **Active Learning**, hardened with a **Defense-in-Depth AI Cybersecurity layer** and presented in a **high-contrast achromatic monolithic UI** with a live 3D wireframe backdrop.

---

## Key Features

### 1. Machine Learning & Active Learning
- **Ridge Regression (`alpha = 0.01`)** trained on `1,460` Ames homes using `22` engineered features (living area, quality, year built, basement, garage, neighborhood, zoning, outdoor area).
- **Automated Preprocessing:** Median/mode imputation, categorical label encoding, and `StandardScaler` normalization.
- **Active Learning Loop (`predictions.db`):** Users submit verified actual sale prices; after `3` verified entries, the backend retrains on combined original + verified data and promotes the updated model only if validation $R^2$ improves.

### 2. Defense-in-Depth Cybersecurity Layer (`backend/security.py`)
- **Cryptographic Model Integrity (CWE-502 Defense):** Generates and verifies SHA-256 checksums (`model/model_hashes.json`) across all `6` `.pkl` artifacts before `joblib.load()`, and automatically re-signs after valid active-learning updates.
- **Adversarial & Out-of-Distribution (OOD) Guard:** `IsolationForest` (`150` trees) + standardized Z-score scoring flags/blocks extreme adversarial inputs (`HTTP 422`).
- **Active-Learning Anti-Poisoning Guard:** Rejects/quarantines manipulated feedback outside `[$10,000, $2,000,000]` or deviating beyond `0.3x–3.0x` of predicted price (`HTTP 422`).
- **Rate Limiting (Anti-Extraction & DoS):** Thread-safe `SlidingWindowRateLimiter` (`12 req / 30s` on `/predict` → `HTTP 429`; `6 req / 60s` on `/api/auth/login`).
- **Token-Based Admin Authentication:** Destructive and privileged routes (`DELETE /api/history/delete/<id>`, `DELETE /api/history/clear`, `POST /api/force-retrain`) require an **HMAC-SHA256 signed Bearer token** issued via `/api/auth/login` using `backend/.admin_token` (`HTTP 401` otherwise).
- **API & Web Hardening:** `debug=False`, strict schema & XSS/SQLi input validation (`HTTP 400`), column allowlists on analytics endpoints, restricted CORS, sanitized error messages, and security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cache-Control: no-store`).

### 3. Monolithic 3D Analytics & Security UI (`frontend/`)
- **7 Interactive Tabs:** `Home`, `Price Predictor`, `3D Analytics`, `Correlation`, `History`, `AI Security`, and `About`.
- **Achromatic Obsidian Monolithic Design:** High-contrast `#060606` / `#101010` palette with `Space Grotesk` + `IBM Plex Mono` typography and a zero-dependency 60fps 3D wireframe canvas (`frontend/bg3d.js`).
- **Live Attack Simulator (`AI Security` Tab):** Built-in demo triggers for Adversarial OOD (`422`), XSS/SQLi Probe (`400`), Active-Learning Poisoning (`422`), Model Extraction Burst (`429`), and Unauthorized Delete Probe (`401`), plus live SHA-256 manifest status and audit logs.

---

## Project Structure

```text
HousePricePreApp/
├── Ames_House_Price_Predictor.pptx   # Submission presentation (6 slides)
├── README.md
├── .gitignore
├── backend/
│   ├── app.py                        # Hardened Flask REST API + Active Learning + UI server
│   ├── model.py                      # Ridge + IsolationForest training & SHA-256 manifest builder
│   ├── security.py                   # SHA-256 checks, OOD detector, rate limiter, HMAC token auth
│   ├── poisoning_demo.py             # 5% Data Poisoning attack vs. defense benchmark
│   ├── requirements.txt
│   ├── predictions.db                # SQLite store for predictions & model versions
│   └── data/                         # train.csv, test.csv, submission.csv, data_description.txt
├── frontend/
│   ├── index.html                    # 7-tab web interface
│   ├── style.css                     # Achromatic monolithic stylesheet
│   ├── script.js                     # API client, Plotly/Chart.js visuals, Admin auth & simulator
│   └── bg3d.js                       # 60fps 3D wireframe monolith canvas backdrop
└── model/
    ├── ridge_model.pkl
    ├── scaler.pkl
    ├── label_encoders.pkl
    ├── imputation_values.pkl
    ├── feature_info.pkl
    ├── anomaly_detector.pkl
    └── model_hashes.json             # SHA-256 integrity manifest
```

---

## Quick Start

### 1. Install Dependencies
```bash
pip install -r backend/requirements.txt
```

### 2. (Optional) Train & Sign Model Artifacts
```bash
python backend/model.py
```

### 3. Run the Application
```bash
python backend/app.py
```
Open **http://127.0.0.1:5000/ui/** in your browser.

> **Admin Access for History Deletion:** On first run, the backend generates a secret passkey in `backend/.admin_token` (also printed in the startup terminal). Paste it into the **Admin Token** bar on the **History** tab to unlock record deletion or history clearing.

### 4. Run the Data Poisoning Benchmark
```bash
python backend/poisoning_demo.py
```

---

## Observed Results

### Ridge Regression Baseline (`backend/model.py`)
| Metric | Value |
|---|---:|
| Validation $R^2$ | `0.8293` (`~83%`) |
| 5-Fold CV Mean $R^2$ | `0.7746` |
| Validation RMSE | `$36,185.41` |
| Validation MAE | `$22,498.14` |

### 5% Data Poisoning Benchmark (`backend/poisoning_demo.py`)
| Scenario | $R^2$ Score | RMSE | MAE | Outcome |
|---|---:|---:|---:|---|
| Clean Baseline (`Ridge`) | `0.8139` | `$37,783.13` | `$22,950.96` | Normal baseline |
| 5% Poisoned (`Unprotected Ridge`) | `-1.1843` | `$129,437.84` | `$99,446.84` | Model collapsed |
| Defended (`Huber + IsoForest Sanitized`) | `0.8170` | `$37,467.68` | `$21,586.44` | **`58/58` poisoned rows caught** |
