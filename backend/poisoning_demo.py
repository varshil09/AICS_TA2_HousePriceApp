"""Data Poisoning Attack & Defense Benchmark for Ames House Price Model.

Demonstrates:
1. Clean Baseline: Standard Ridge Regression on clean training data.
2. Poisoning Attack (5%): Injecting high-leverage manipulated samples into training data.
3. Defended Pipeline: Huber residual screening + IsolationForest sanitization + Ridge refit.
"""

import os
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import HuberRegressor, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder, StandardScaler


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_PATH = os.path.join(BASE_DIR, "data", "train.csv")

KEY_FEATURES = [
    "GrLivArea", "TotalBsmtSF", "LotArea", "1stFlrSF", "2ndFlrSF",
    "OverallQual", "OverallCond", "YearBuilt", "YearRemodAdd",
    "BedroomAbvGr", "KitchenAbvGr", "TotRmsAbvGrd", "FullBath", "HalfBath",
    "GarageCars", "GarageArea", "Neighborhood", "MSZoning",
    "Fireplaces", "WoodDeckSF", "OpenPorchSF", "LotFrontage",
]


def prepare_data():
    df = pd.read_csv(DATA_PATH)
    X = df[KEY_FEATURES].copy()
    y = df["SalePrice"].copy()

    num_cols = X.select_dtypes(include=["int64", "float64"]).columns.tolist()
    cat_cols = X.select_dtypes(include=["object"]).columns.tolist()

    X_train, X_val, y_train, y_val = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    for col in num_cols:
        med = X_train[col].median()
        X_train[col] = X_train[col].fillna(med)
        X_val[col] = X_val[col].fillna(med)

    for col in cat_cols:
        mode = X_train[col].mode()[0]
        X_train[col] = X_train[col].fillna(mode)
        X_val[col] = X_val[col].fillna(mode)
        le = LabelEncoder()
        all_vals = pd.concat([X_train[col].astype(str), X_val[col].astype(str)]).unique()
        le.fit(all_vals)
        X_train[col] = le.transform(X_train[col].astype(str))
        X_val[col] = le.transform(X_val[col].astype(str))

    return X_train, X_val, y_train, y_val


def evaluate(model, X_val_scaled, y_val, label: str) -> dict:
    preds = model.predict(X_val_scaled)
    r2 = r2_score(y_val, preds)
    rmse = float(np.sqrt(mean_squared_error(y_val, preds)))
    mae = float(mean_absolute_error(y_val, preds))
    print(f"{label:<45} | R2: {r2:7.4f} | RMSE: ${rmse:10,.2f} | MAE: ${mae:9,.2f}")
    return {"label": label, "r2": r2, "rmse": rmse, "mae": mae}


def main():
    rng = np.random.default_rng(42)
    X_train, X_val, y_train, y_val = prepare_data()

    print("=" * 90)
    print("DATA POISONING SIMULATION & DEFENSE EVALUATION")
    print("=" * 90)

    clean_scaler = StandardScaler()
    X_tr_clean_s = clean_scaler.fit_transform(X_train)
    X_va_clean_s = clean_scaler.transform(X_val)

    clean_ridge = Ridge(alpha=50.0)
    clean_ridge.fit(X_tr_clean_s, y_train)
    evaluate(clean_ridge, X_va_clean_s, y_val, "1. Clean Baseline (Ridge)")

    X_train_pois = X_train.copy()
    y_train_pois = y_train.astype(float).copy()
    n_poison = max(1, int(0.05 * len(X_train_pois)))
    poison_idx = rng.choice(X_train_pois.index.to_numpy(), size=n_poison, replace=False)

    X_train_pois.loc[poison_idx, "OverallQual"] = 2
    X_train_pois.loc[poison_idx, "GrLivArea"] = 600
    y_train_pois.loc[poison_idx] = rng.uniform(1_500_000, 2_200_000, size=n_poison)

    pois_scaler = StandardScaler()
    X_tr_pois_s = pois_scaler.fit_transform(X_train_pois)
    X_va_pois_s = pois_scaler.transform(X_val)

    poisoned_ridge = Ridge(alpha=50.0)
    poisoned_ridge.fit(X_tr_pois_s, y_train_pois)
    evaluate(poisoned_ridge, X_va_pois_s, y_val, f"2. Unprotected Ridge ({n_poison} poisoned = 5%)")

    huber_scout = HuberRegressor(alpha=50.0, epsilon=1.35, max_iter=2000)
    huber_scout.fit(X_tr_pois_s, y_train_pois)
    residuals = np.abs(y_train_pois.to_numpy() - huber_scout.predict(X_tr_pois_s))
    mad = float(np.median(residuals)) + 1e-6
    robust_z = residuals / (1.4826 * mad)

    feat_iso = IsolationForest(contamination=0.03, random_state=42)
    iso_inliers = feat_iso.fit_predict(X_tr_pois_s) == 1
    keep_mask = (robust_z <= 3.5) & iso_inliers

    detected_poison = int((~pd.Series(keep_mask, index=X_train_pois.index).loc[poison_idx]).sum())

    X_sanitized = X_train_pois[keep_mask]
    y_sanitized = y_train_pois[keep_mask]

    def_scaler = StandardScaler()
    X_tr_def_s = def_scaler.fit_transform(X_sanitized)
    X_va_def_s = def_scaler.transform(X_val)

    defended_model = Ridge(alpha=50.0)
    defended_model.fit(X_tr_def_s, y_sanitized)
    evaluate(defended_model, X_va_def_s, y_val, "3. Defended (Huber+IsoForest Sanitized)")

    print("-" * 90)
    print(f"Poisoned samples injected: {n_poison} | Caught by defense: {detected_poison}/{n_poison}")
    print("=" * 90)


if __name__ == "__main__":
    main()
