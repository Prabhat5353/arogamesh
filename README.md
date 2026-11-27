# ArogyaMesh — Offline-First Clinical Intelligence & Zero-Trust Health Mesh

## Architecture
- `colab-ml-pipeline/` — Self-contained Colab T4 GPU notebook (`01_ArogyaMesh_Data_And_Training.ipynb`) + local CPU bootstrap (`local_bootstrap.py`) building `medicines.db` (canonical salt hashes, release-type locks, NTI flags, DDI rules, lab ranges) and custom spaCy Pharmaceutical NER (`ner_model_best/`).
- `ml-vision-service/` — FastAPI clinical vision engine (Port `8000`) with OpenCV glare suppression/CLAHE/deskewing, PP-OCRv4 ONNX (`rapidocr-onnxruntime`) + custom spaCy NER, Jan Aushadhi unit-price optimizer, Overpass pharmacy locator, DDI guard, and Hindi/English TTS.
- `api-gateway/` — Node.js Express backend (Port `4000`) with CRDT vector-clock delta sync and Zero-Trust AES-256-GCM Break-Glass 30-minute ephemeral token issuer + SHA-256 hash-chained audit ledger.
- `web-client/` — React 18 + Vite + Tailwind CSS Clinical PWA (Port `5173`) with IndexedDB offline persistence, bilingual English/Hindi UI, Patient Scanner, Prescription De-Jargoner, and ER Break-Glass & District Mesh Monitor.
- `android-app/` — Native Kotlin + Jetpack Compose MVVM Android app with CameraX glare-alignment scanner, Room SQLite offline DB, Nearby Connections P2P mesh, and Lock-Screen Emergency QR Card.

## Quick Launch
1. **ML Vision Service (Port 8000):**
   ```bash
   cd ml-vision-service && .venv/bin/python -m uvicorn app.main:app --port 8000
   ```
2. **API Gateway (Port 4000):**
   ```bash
   cd api-gateway && npm start
   ```
3. **Web PWA Client (Port 5173):**
   ```bash
   cd web-client && npm run dev
   ```
4. **End-to-End Verification:**
   ```bash
   ml-vision-service/.venv/bin/python tests/e2e_verify.py
   ```
