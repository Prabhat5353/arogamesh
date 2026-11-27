"""
ArogyaMesh End-to-End Integration Test Suite
Verifies all 4 Feature Suites against live FastAPI (8000) and Node.js API Gateway (4000).
"""

import io
import json
import subprocess
import sys
import time
from pathlib import Path

import httpx
import numpy as np
import cv2

ROOT = Path(__file__).resolve().parent.parent


def make_glare_strip_png() -> bytes:
    """Create a synthetic shiny aluminum blister-pack image with specular glare."""
    img = np.full((320, 700, 3), 210, dtype=np.uint8)
    cv2.putText(img, "Telmisartan 40mg IP", (40, 120), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (20, 20, 20), 2)
    cv2.putText(img, "15 Tablets MRP Rs. 184.50", (40, 190), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (30, 30, 30), 2)
    # Add simulated specular foil glare circle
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
        print("Waiting for ml-vision-service & api-gateway...")
        ml_h = wait_for_health("http://127.0.0.1:8000/health")
        gw_h = wait_for_health("http://127.0.0.1:4000/health")
        print(f"  [OK] ML Health: {ml_h}")
        print(f"  [OK] GW Health: {gw_h}")

        # 1. Feature Suite 1: Strip Image Upload + Glare Removal + Generic Savings + Release Lock + NTI
        png_bytes = make_glare_strip_png()
        r1 = httpx.post(
            "http://127.0.0.1:8000/api/v1/scan-medicine",
            files={"file": ("strip.png", io.BytesIO(png_bytes), "image/png")},
            data={"brand_hint": "Telma 40", "include_tts": "false"},
            timeout=20.0,
        )
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert d1["clinical_match"]["matched"] is True
        assert d1["clinical_match"]["release_type_locked"] == "IR"
        assert d1["clinical_match"]["savings_percent"] > 70.0
        print(f"  [PASS] Suite 1A: Telma 40 strip scan -> {d1['clinical_match']['savings_percent']}% Jan Aushadhi savings")

        # Release-type lock check (SR must stay SR)
        r1b = httpx.post(
            "http://127.0.0.1:8000/api/v1/scan-medicine",
            data={"ocr_text": "Metformin 500mg SR Tablets MRP Rs. 48.00 20 Tablets", "brand_hint": "Glycomet-SR 500", "include_tts": "false"},
            timeout=10.0,
        )
        assert r1b.json()["clinical_match"]["release_type_locked"] == "SR"
        print("  [PASS] Suite 1B: Release-type lock verified (SR locked to SR)")

        # NTI Guardrail check (Warfarin)
        r1c = httpx.post(
            "http://127.0.0.1:8000/api/v1/scan-medicine",
            data={"ocr_text": "Warfarin 5mg IP Tablets", "brand_hint": "Warf 5", "include_tts": "false"},
            timeout=10.0,
        )
        assert r1c.json()["clinical_match"]["nti_warning"]["is_nti"] is True
        print("  [PASS] Suite 1C: NTI Guardrail triggered for Warfarin 5mg")

        # 2. Feature Suite 2: Prescription De-Jargoner + Lab Insights + DDI Guard
        r2 = httpx.post(
            "http://127.0.0.1:8000/api/v1/scan-prescription",
            data={
                "prescription_text": "Tab Metformin 500mg SR 1-0-1 PC\nTab Ibuprofen 400mg SOS\nHbA1c: 8.2\nHemoglobin: 10.4",
                "active_cabinet_salts": json.dumps(["Warfarin 5mg"]),
                "include_tts": "false",
            },
            timeout=10.0,
        )
        assert r2.status_code == 200, r2.text
        d2 = r2.json()
        assert len(d2["medication_schedules"]) >= 2
        assert any(lf["marker"] == "HbA1c" and lf["status"] == "HIGH" for lf in d2["lab_findings"])
        assert any(a["severity"] == "Contraindicated" for a in d2["ddi_alerts"])
        print("  [PASS] Suite 2: Prescription 1-0-1, HbA1c HIGH alert, & Warfarin+Ibuprofen Contraindicated DDI verified")

        # 3. Feature Suite 3: Offline CRDT Vector-Clock Delta Sync + Conflict Resolution
        r3 = httpx.post(
            "http://127.0.0.1:4000/api/v1/sync/deltas",
            json={
                "deviceId": "ANDROID-P2P-RELAY-01",
                "clientVectorClock": {"PHC-Sitapur-Node-A": 3, "ASHA-Worker-04": 2},
                "deltas": [
                    {
                        "recordId": "TRIAGE-PHC-01",
                        "clinicNode": "PHC-Sitapur-Node-A",
                        "patientId": "PAT-ABHA-1001",
                        "triageLevel": "GREEN",
                        "notes": "Follow-up synced via P2P relay",
                        "vectorClock": {"PHC-Sitapur-Node-A": 3, "ASHA-Worker-04": 2},
                        "hlcTimestamp": int(time.time() * 1000),
                    }
                ],
            },
            timeout=10.0,
        )
        assert r3.status_code == 200, r3.text
        assert r3.json()["processedCount"] == 1
        print(f"  [PASS] Suite 3: CRDT Delta Sync verified ({r3.json()['results'][0]['status']})")

        # 4. Feature Suite 4: Zero-Trust Break-Glass 30-Min Token + SHA-256 Hash-Chained Audit
        r4 = httpx.post(
            "http://127.0.0.1:4000/api/v1/emergency/break-glass",
            json={
                "patientId": "PAT-ABHA-1001",
                "qrToken": "BG-QR-1001-SECURE",
                "doctorId": "DOC-AIIMS-4092",
                "gps": {"lat": 28.5672, "lon": 77.21},
            },
            timeout=10.0,
        )
        assert r4.status_code == 200, r4.text
        d4 = r4.json()
        assert d4["accessGranted"] is True
        assert d4["ttlSeconds"] == 1800
        assert d4["fullHistoryLocked"] is True
        assert d4["emergencyVitals"]["bloodGroup"] == "O+"

        # Verify token & audit hash chain
        v_tok = httpx.post("http://127.0.0.1:4000/api/v1/emergency/verify-token", json={"token": d4["ephemeralToken"]}).json()
        assert v_tok["valid"] is True
        audit = httpx.get("http://127.0.0.1:4000/api/v1/emergency/audit-logs").json()
        assert audit["chainVerification"]["valid"] is True
        print("  [PASS] Suite 4: Break-Glass 30-min token + SHA-256 hash-chained audit ledger verified")
        print("\nALL 4 FEATURE SUITES PASSED END-TO-END!")

    finally:
        ml_proc.terminate()
        gw_proc.terminate()
        ml_proc.wait(timeout=5)
        gw_proc.wait(timeout=5)


if __name__ == "__main__":
    run_all()
