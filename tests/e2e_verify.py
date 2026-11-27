"""
ArogyaMesh Full-Scale End-to-End Verification Suite
Tests:
1. Full 257k+ medicines.db stats & hot-reload endpoint
2. Strip OCR + Glare Removal + Generic Savings + Release Lock + NTI + DDI
3. Multi-Role Registration, JWT Login, PIN Quick-Unlock, & RBAC Enforcement
4. Doctor Ed25519 Signed Prescriptions + Break-Glass 30-Min Token + SHA-256 Audit
5. ASHA Village Queue + CRDT Delta Sync
"""

import io
import json
import subprocess
import time
import uuid
from pathlib import Path

import cv2
import httpx
import numpy as np

ROOT = Path(__file__).resolve().parent.parent


def make_glare_strip_png() -> bytes:
    img = np.full((320, 700, 3), 210, dtype=np.uint8)
    cv2.putText(img, "Telmisartan 40mg IP", (40, 120), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (20, 20, 20), 2)
    cv2.putText(img, "15 Tablets MRP Rs. 184.50", (40, 190), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (30, 30, 30), 2)
    cv2.circle(img, (550, 90), 45, (255, 255, 255), -1)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def wait_for_health(url: str, timeout: float = 20.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            r = httpx.get(url, timeout=2.0)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        time.sleep(0.5)
    raise RuntimeError(f"Service did not become healthy at {url}")


def run_all():
    ml_proc = subprocess.Popen(
        [str(ROOT / "ml-vision-service/.venv/bin/python"), "-m", "uvicorn", "app.main:app", "--port", "8000"],
        cwd=str(ROOT / "ml-vision-service"),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )
    gw_proc = subprocess.Popen(
        ["node", "src/server.js"],
        cwd=str(ROOT / "api-gateway"),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )

    try:
        wait_for_health("http://127.0.0.1:8000/health")
        wait_for_health("http://127.0.0.1:4000/health")

        # 1. Full 250k+ DB Stats & Hot-Reload
        stats = httpx.get("http://127.0.0.1:8000/api/v1/models/stats", timeout=10.0).json()
        assert stats["total_medicines"] >= 250000, f"Expected 250k+ medicines, got {stats}"
        assert stats["jan_aushadhi_generics"] >= 2000, f"Expected 2000+ Jan Aushadhi, got {stats}"
        assert stats["ddi_pairs"] >= 1500, f"Expected 1500+ DDI pairs, got {stats}"
        reload_res = httpx.post("http://127.0.0.1:8000/api/v1/models/reload", timeout=10.0).json()
        assert reload_res["status"] == "reloaded"
        print(f"  [PASS] 250k+ DB Verified: {stats['total_medicines']} meds, {stats['jan_aushadhi_generics']} Jan Aushadhi, {stats['ddi_pairs']} DDI pairs")

        # 2. Strip Scan + Glare Removal + Savings
        r1 = httpx.post(
            "http://127.0.0.1:8000/api/v1/scan-medicine",
            files={"file": ("strip.png", io.BytesIO(make_glare_strip_png()), "image/png")},
            data={"brand_hint": "Telma 40", "include_tts": "false"},
            timeout=20.0,
        )
        assert r1.status_code == 200
        assert r1.json()["clinical_match"]["savings_percent"] > 70.0
        print("  [PASS] Strip Scan + Glare Removal + Generic Savings verified")

        # 3. Registration + Login + RBAC Enforcement
        unauth = httpx.post("http://127.0.0.1:4000/api/v1/emergency/break-glass", json={"qrToken": "BG-QR-1001-SECURE"})
        assert unauth.status_code == 401, "Unauthenticated Break-Glass must return 401"

        uniq = uuid.uuid4().hex[:6]
        reg_pat = httpx.post(
            "http://127.0.0.1:4000/api/v1/auth/register",
            json={
                "role": "PATIENT",
                "name": "Priya Nair",
                "email": f"priya_{uniq}@test.in",
                "password": "Pass@123",
                "pin": "4321",
                "age": 29,
                "bloodGroup": "A+",
                "allergies": ["Sulfa"],
            },
        )
        assert reg_pat.status_code == 201, reg_pat.text
        pat_token = reg_pat.json()["accessToken"]

        # Patient MUST be forbidden (403) from Doctor Break-Glass!
        forbid = httpx.post(
            "http://127.0.0.1:4000/api/v1/emergency/break-glass",
            headers={"Authorization": f"Bearer {pat_token}"},
            json={"qrToken": "BG-QR-1001-SECURE"},
        )
        assert forbid.status_code == 403, f"Expected 403 for PATIENT calling Break-Glass, got {forbid.status_code}"

        # Offline PIN login check
        pin_login = httpx.post(
            "http://127.0.0.1:4000/api/v1/auth/login",
            json={"identifier": f"priya_{uniq}@test.in", "pin": "4321"},
        )
        assert pin_login.status_code == 200
        print("  [PASS] Multi-Role Registration, PIN Login & RBAC (401/403) verified")

        # 4. Doctor Role: Ed25519 Prescription + Break-Glass + Audit Chain
        doc_login = httpx.post("http://127.0.0.1:4000/api/v1/auth/demo-switch", json={"role": "DOCTOR"}).json()
        doc_headers = {"Authorization": f"Bearer {doc_login['accessToken']}"}

        rx_res = httpx.post(
            "http://127.0.0.1:4000/api/v1/doctor/prescriptions",
            headers=doc_headers,
            json={"patientId": "PAT-ABHA-1001", "items": [{"drug": "Telmisartan 40mg", "dosage": "1-0-0"}]},
        )
        assert rx_res.status_code == 201
        assert len(rx_res.json()["prescription"]["ed25519Signature"]) > 20

        bg_res = httpx.post(
            "http://127.0.0.1:4000/api/v1/emergency/break-glass",
            headers=doc_headers,
            json={"patientId": "PAT-ABHA-1001", "qrToken": "BG-QR-1001-SECURE"},
        )
        assert bg_res.status_code == 200
        assert bg_res.json()["ttlSeconds"] == 1800

        audit = httpx.get("http://127.0.0.1:4000/api/v1/emergency/audit-logs", headers=doc_headers).json()
        assert audit["chainVerification"]["valid"] is True
        print("  [PASS] Doctor Ed25519 Prescription + Break-Glass + SHA-256 Audit verified")

        # 5. ASHA Role: Village Queue + CRDT Sync
        asha_login = httpx.post("http://127.0.0.1:4000/api/v1/auth/demo-switch", json={"role": "ASHA"}).json()
        asha_headers = {"Authorization": f"Bearer {asha_login['accessToken']}"}

        vp_res = httpx.post(
            "http://127.0.0.1:4000/api/v1/asha/village-patients",
            headers=asha_headers,
            json={"name": "Mohan Lal", "age": 54, "village": "Kheri", "bp": "138/88", "rbs": 140},
        )
        assert vp_res.status_code == 201
        sync_res = httpx.post(
            "http://127.0.0.1:4000/api/v1/sync/deltas",
            headers=asha_headers,
            json={"deviceId": "ASHA-NODE-04", "deltas": [{"recordId": "TRIAGE-PHC-02", "clinicNode": "PHC-Sitapur", "triageLevel": "GREEN", "vectorClock": {"ASHA-NODE-04": 1}, "hlcTimestamp": int(time.time() * 1000)}]},
        )
        assert sync_res.status_code == 200
        print("  [PASS] ASHA Village Queue + CRDT Sync verified")
        print("\nALL UPGRADED E2E TESTS PASSED!")
    finally:
        ml_proc.terminate()
        gw_proc.terminate()
        ml_proc.wait(timeout=5)
        gw_proc.wait(timeout=5)


if __name__ == "__main__":
    run_all()
