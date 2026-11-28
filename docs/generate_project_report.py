"""
Generates 5 high-resolution (300 DPI) engineering diagrams and a complete,
formatted Major Project Report (.docx) for Medicap (ArogyaMesh).
"""

from pathlib import Path
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

ROOT = Path(__file__).resolve().parent.parent
DIAG_DIR = ROOT / "docs" / "diagrams"
DIAG_DIR.mkdir(parents=True, exist_ok=True)
DOCX_PATH = ROOT / "docs" / "Medicap_Major_Project_Report.docx"

TEAL = "#1D868B"
NAVY = "#122B41"
SLATE = "#5C697B"
AMBER = "#F8A441"
CRIMSON = "#D41616"
LIGHT_TEAL = "#F0FDFA"
LIGHT_BG = "#F8FAFC"


def _box(ax, x, y, w, h, text, fc="white", ec=TEAL, tc=NAVY, fs=9, bold=True):
    rect = patches.FancyBboxPatch(
        (x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.02",
        facecolor=fc, edgecolor=ec, linewidth=1.6
    )
    ax.add_patch(rect)
    ax.text(
        x + w / 2, y + h / 2, text,
        ha="center", va="center", fontsize=fs,
        fontweight="bold" if bold else "normal", color=tc, wrap=True
    )


def _arrow(ax, x1, y1, x2, y2, color=SLATE):
    ax.annotate(
        "", xy=(x2, y2), xytext=(x1, y1),
        arrowprops=dict(arrowstyle="-|>", color=color, lw=1.4)
    )


def _draw_actor(ax, x, y, label):
    # Stick figure
    head = patches.Circle((x, y + 0.055), 0.018, fill=False, edgecolor=NAVY, lw=1.6)
    ax.add_patch(head)
    ax.plot([x, x], [y + 0.037, y - 0.01], color=NAVY, lw=1.6)
    ax.plot([x - 0.025, x + 0.025], [y + 0.02, y + 0.02], color=NAVY, lw=1.6)
    ax.plot([x, x - 0.02], [y - 0.01, y - 0.045], color=NAVY, lw=1.6)
    ax.plot([x, x + 0.02], [y - 0.01, y - 0.045], color=NAVY, lw=1.6)
    ax.text(x, y - 0.07, label, ha="center", va="top", fontsize=9, fontweight="bold", color=NAVY)


def make_use_case_diagram():
    fig, ax = plt.subplots(figsize=(11, 7), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.set_title("Medicap — UML Use Case Diagram", fontsize=14, fontweight="bold", color=NAVY, pad=12)

    # System boundary
    boundary = patches.Rectangle((0.22, 0.06), 0.56, 0.88, fill=True, facecolor=LIGHT_BG, edgecolor=NAVY, lw=1.8, linestyle="--")
    ax.add_patch(boundary)
    ax.text(0.50, 0.915, "Medicap Clinical Intelligence & Zero-Trust Platform", ha="center", fontsize=10.5, fontweight="bold", color=TEAL)

    # Actors
    _draw_actor(ax, 0.09, 0.72, "Patient / Family")
    _draw_actor(ax, 0.09, 0.28, "ASHA Health\nWorker")
    _draw_actor(ax, 0.91, 0.72, "Verified ER\nDoctor")
    _draw_actor(ax, 0.91, 0.25, "External APIs\n(RxNorm/OSM)")

    use_cases = [
        (0.50, 0.82, "Scan Medicine Strip (OpenCV + PP-OCRv4)"),
        (0.50, 0.72, "Compare Jan Aushadhi & Online Prices"),
        (0.50, 0.62, "6-Language Neural Voice & Transcript"),
        (0.50, 0.52, "Upload Lab Report / Rx & DDI Check"),
        (0.50, 0.42, "Share Treatment UID / QR & Govt Schemes"),
        (0.50, 0.32, "30-Min Break-Glass Emergency Unlock"),
        (0.50, 0.22, "Ed25519 Signed Rx & SHA-256 Audit Log"),
        (0.50, 0.12, "Offline CRDT P2P Village Triage Sync"),
    ]
    for cx, cy, label in use_cases:
        ell = patches.Ellipse((cx, cy), 0.46, 0.072, facecolor="white", edgecolor=TEAL, lw=1.5)
        ax.add_patch(ell)
        ax.text(cx, cy, label, ha="center", va="center", fontsize=8.5, fontweight="bold", color=NAVY)

    # Associations
    for cy in [0.82, 0.72, 0.62, 0.52, 0.42]:
        ax.plot([0.13, 0.27], [0.72, cy], color=SLATE, lw=1.1)
    for cy in [0.12, 0.42, 0.52]:
        ax.plot([0.13, 0.27], [0.28, cy], color=SLATE, lw=1.1)
    for cy in [0.42, 0.32, 0.22, 0.52]:
        ax.plot([0.87, 0.73], [0.72, cy], color=CRIMSON if cy == 0.32 else SLATE, lw=1.2)
    for cy in [0.72, 0.52]:
        ax.plot([0.87, 0.73], [0.25, cy], color=SLATE, lw=1.0, linestyle=":")

    fig.tight_layout()
    fig.savefig(DIAG_DIR / "01_use_case_diagram.png", dpi=300)
    plt.close(fig)


def _chen_entity(ax, x, y, w, h, label, weak=False):
    rect = patches.Rectangle((x - w / 2, y - h / 2), w, h, facecolor=LIGHT_TEAL if not weak else "#FFFBEB", edgecolor=NAVY, lw=1.8)
    ax.add_patch(rect)
    if weak:
        inner = patches.Rectangle((x - w / 2 + 0.006, y - h / 2 + 0.006), w - 0.012, h - 0.012, fill=False, edgecolor=NAVY, lw=1.2)
        ax.add_patch(inner)
    ax.text(x, y, label, ha="center", va="center", fontsize=8.5, fontweight="bold", color=NAVY)


def _chen_diamond(ax, x, y, w, h, label, identifying=False):
    pts = [[x, y + h / 2], [x + w / 2, y], [x, y - h / 2], [x - w / 2, y]]
    poly = patches.Polygon(pts, facecolor="white", edgecolor=TEAL, lw=1.7)
    ax.add_patch(poly)
    if identifying:
        pts_in = [[x, y + h / 2 - 0.007], [x + w / 2 - 0.01, y], [x, y - h / 2 + 0.007], [x - w / 2 + 0.01, y]]
        ax.add_patch(patches.Polygon(pts_in, fill=False, edgecolor=TEAL, lw=1.1))
    ax.text(x, y, label, ha="center", va="center", fontsize=7.5, fontweight="bold", color=TEAL)


def _chen_attr(ax, ex, ey, ax_pos, ay_pos, label, pk=False, multivalued=False):
    ax.plot([ex, ax_pos], [ey, ay_pos], color=SLATE, lw=1.0, zorder=1)
    ell = patches.Ellipse((ax_pos, ay_pos), 0.115, 0.044, facecolor="white", edgecolor=SLATE, lw=1.2, zorder=2)
    ax.add_patch(ell)
    if multivalued:
        ell2 = patches.Ellipse((ax_pos, ay_pos), 0.103, 0.035, fill=False, edgecolor=SLATE, lw=0.9, zorder=2)
        ax.add_patch(ell2)
    txt = ax.text(ax_pos, ay_pos, label, ha="center", va="center", fontsize=6.8, fontweight="bold" if pk else "normal", color=NAVY, zorder=3)
    if pk:
        # Underline PK attribute
        ax.plot([ax_pos - 0.032, ax_pos + 0.032], [ay_pos - 0.011, ay_pos - 0.011], color=NAVY, lw=1.0, zorder=4)


def make_er_diagram():
    fig, ax = plt.subplots(figsize=(13, 8.5), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.set_title("Medicap — Entity-Relationship Diagram (Chen Notation)", fontsize=14, fontweight="bold", color=NAVY, pad=12)

    # Entities (Rectangles & Double Rectangles for Weak Entities)
    _chen_entity(ax, 0.22, 0.72, 0.13, 0.065, "USER")
    _chen_entity(ax, 0.22, 0.34, 0.14, 0.065, "EMERGENCY_VAULT", weak=True)
    _chen_entity(ax, 0.50, 0.85, 0.14, 0.065, "FAMILY_PROFILE", weak=True)
    _chen_entity(ax, 0.78, 0.72, 0.14, 0.065, "MEDICAL_RECORD")
    _chen_entity(ax, 0.50, 0.34, 0.13, 0.065, "SALT")
    _chen_entity(ax, 0.80, 0.34, 0.13, 0.065, "MEDICINE")
    _chen_entity(ax, 0.22, 0.10, 0.13, 0.065, "AUDIT_LOG")
    _chen_entity(ax, 0.50, 0.10, 0.14, 0.065, "CRDT_DELTA")

    # Diamonds (Relationships) with Cardinalities
    # USER (1) -- <HAS> -- (N) FAMILY_PROFILE
    _chen_diamond(ax, 0.36, 0.78, 0.10, 0.065, "HAS", identifying=True)
    ax.plot([0.285, 0.31], [0.74, 0.78], color=NAVY, lw=1.3)
    ax.plot([0.41, 0.43], [0.78, 0.84], color=NAVY, lw=1.3)
    ax.text(0.295, 0.77, "1", fontsize=8, fontweight="bold", color=CRIMSON)
    ax.text(0.415, 0.82, "N", fontsize=8, fontweight="bold", color=CRIMSON)

    # USER (1) -- <UPLOADS> -- (N) MEDICAL_RECORD
    _chen_diamond(ax, 0.50, 0.68, 0.11, 0.065, "UPLOADS")
    ax.plot([0.285, 0.445], [0.71, 0.68], color=NAVY, lw=1.3)
    ax.plot([0.555, 0.71], [0.68, 0.71], color=NAVY, lw=1.3)
    ax.text(0.31, 0.705, "1", fontsize=8, fontweight="bold", color=CRIMSON)
    ax.text(0.68, 0.705, "N", fontsize=8, fontweight="bold", color=CRIMSON)

    # USER (1) -- <OWNS> -- (1) EMERGENCY_VAULT
    _chen_diamond(ax, 0.22, 0.53, 0.10, 0.065, "OWNS", identifying=True)
    ax.plot([0.22, 0.22], [0.687, 0.562], color=NAVY, lw=1.3)
    ax.plot([0.22, 0.22], [0.497, 0.372], color=NAVY, lw=1.3)
    ax.text(0.23, 0.63, "1", fontsize=8, fontweight="bold", color=CRIMSON)
    ax.text(0.23, 0.42, "1", fontsize=8, fontweight="bold", color=CRIMSON)

    # EMERGENCY_VAULT (1) -- <LOGS> -- (N) AUDIT_LOG
    _chen_diamond(ax, 0.22, 0.22, 0.10, 0.065, "LOGS")
    ax.plot([0.22, 0.22], [0.307, 0.252], color=NAVY, lw=1.3)
    ax.plot([0.22, 0.22], [0.187, 0.132], color=NAVY, lw=1.3)
    ax.text(0.23, 0.28, "1", fontsize=8, fontweight="bold", color=CRIMSON)
    ax.text(0.23, 0.15, "N", fontsize=8, fontweight="bold", color=CRIMSON)

    # SALT (1) -- <FORMULATES> -- (N) MEDICINE
    _chen_diamond(ax, 0.65, 0.34, 0.12, 0.065, "FORMULATES")
    ax.plot([0.565, 0.59], [0.34, 0.34], color=NAVY, lw=1.3)
    ax.plot([0.71, 0.735], [0.34, 0.34], color=NAVY, lw=1.3)
    ax.text(0.575, 0.355, "1", fontsize=8, fontweight="bold", color=CRIMSON)
    ax.text(0.715, 0.355, "N", fontsize=8, fontweight="bold", color=CRIMSON)

    # SALT (M) -- <INTERACTS> -- (N) SALT (Recursive DDI relationship)
    _chen_diamond(ax, 0.50, 0.50, 0.12, 0.065, "INTERACTS\n(DDI)")
    ax.plot([0.48, 0.48], [0.372, 0.467], color=AMBER, lw=1.3)
    ax.plot([0.52, 0.52], [0.372, 0.467], color=AMBER, lw=1.3)
    ax.text(0.465, 0.41, "M", fontsize=8, fontweight="bold", color=CRIMSON)
    ax.text(0.53, 0.41, "N", fontsize=8, fontweight="bold", color=CRIMSON)

    # USER (1) -- <SYNCS> -- (N) CRDT_DELTA
    _chen_diamond(ax, 0.36, 0.20, 0.10, 0.065, "SYNCS")
    ax.plot([0.27, 0.33], [0.687, 0.23], color=SLATE, lw=1.1, linestyle="--")
    ax.plot([0.41, 0.45], [0.20, 0.132], color=SLATE, lw=1.1, linestyle="--")
    ax.text(0.28, 0.58, "1", fontsize=8, fontweight="bold", color=CRIMSON)
    ax.text(0.42, 0.16, "N", fontsize=8, fontweight="bold", color=CRIMSON)

    # Attributes (Ovals)
    _chen_attr(ax, 0.22, 0.72, 0.07, 0.86, "user_id", pk=True)
    _chen_attr(ax, 0.22, 0.72, 0.07, 0.78, "role / pinHash")
    _chen_attr(ax, 0.22, 0.72, 0.07, 0.70, "bloodGroup")
    _chen_attr(ax, 0.22, 0.72, 0.07, 0.62, "allergies", multivalued=True)

    _chen_attr(ax, 0.50, 0.85, 0.38, 0.94, "profile_id", pk=True)
    _chen_attr(ax, 0.50, 0.85, 0.62, 0.94, "relation / age")

    _chen_attr(ax, 0.78, 0.72, 0.91, 0.85, "record_id", pk=True)
    _chen_attr(ax, 0.78, 0.72, 0.92, 0.76, "labFindings")
    _chen_attr(ax, 0.78, 0.72, 0.91, 0.64, "doctorSummary")

    _chen_attr(ax, 0.22, 0.34, 0.07, 0.40, "qrToken", pk=True)
    _chen_attr(ax, 0.22, 0.34, 0.07, 0.30, "aesCiphertext")

    _chen_attr(ax, 0.22, 0.10, 0.07, 0.13, "entryHash", pk=True)
    _chen_attr(ax, 0.22, 0.10, 0.07, 0.05, "gps / timestamp")

    _chen_attr(ax, 0.50, 0.34, 0.39, 0.44, "salt_hash", pk=True)
    _chen_attr(ax, 0.50, 0.34, 0.39, 0.26, "release / is_nti")

    _chen_attr(ax, 0.80, 0.34, 0.92, 0.44, "med_id", pk=True)
    _chen_attr(ax, 0.80, 0.34, 0.92, 0.34, "brand / mrp")
    _chen_attr(ax, 0.80, 0.34, 0.92, 0.24, "is_jan_aushadhi")

    _chen_attr(ax, 0.50, 0.10, 0.65, 0.06, "recordId", pk=True)
    _chen_attr(ax, 0.50, 0.10, 0.65, 0.15, "vectorClock")

    fig.tight_layout()
    fig.savefig(DIAG_DIR / "02_er_diagram.png", dpi=300)
    plt.close(fig)


def make_activity_diagram():
    fig, ax = plt.subplots(figsize=(10, 8), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.set_title("Medicap — Activity Diagram (Medicine Strip & Rx Intelligence Flow)", fontsize=13, fontweight="bold", color=NAVY, pad=12)

    # Start node
    ax.add_patch(patches.Circle((0.5, 0.94), 0.02, facecolor=NAVY))
    _arrow(ax, 0.5, 0.92, 0.5, 0.87)

    _box(ax, 0.28, 0.80, 0.44, 0.07, "1. Capture / Upload Strip or Lab Photo (Web/Android)", fc=LIGHT_TEAL, ec=TEAL)
    _arrow(ax, 0.5, 0.80, 0.5, 0.74)

    _box(ax, 0.28, 0.67, 0.44, 0.07, "2. OpenCV Preprocessor (Glare Inpaint + CLAHE)", fc="white", ec=TEAL)
    _arrow(ax, 0.5, 0.67, 0.5, 0.61)

    _box(ax, 0.28, 0.54, 0.44, 0.07, "3. Multi-Pass PP-OCRv4 + 12,829-Salt NER Extraction", fc="white", ec=TEAL)
    _arrow(ax, 0.5, 0.54, 0.5, 0.47)

    # Decision Diamond
    diamond = patches.Polygon([[0.5, 0.47], [0.64, 0.40], [0.5, 0.33], [0.36, 0.40]], facecolor="#FFFBEB", edgecolor=AMBER, lw=1.8)
    ax.add_patch(diamond)
    ax.text(0.5, 0.40, "Matched in\n257k DB?", ha="center", va="center", fontsize=8.5, fontweight="bold", color=NAVY)

    # No branch
    _arrow(ax, 0.64, 0.40, 0.76, 0.40, AMBER)
    ax.text(0.69, 0.415, "No", fontsize=8, fontweight="bold", color=AMBER)
    _box(ax, 0.76, 0.36, 0.21, 0.08, "Show Manual Search\n& Offline SLM Help", fc="#FFFBEB", ec=AMBER, fs=8)

    # Yes branch
    _arrow(ax, 0.5, 0.33, 0.5, 0.27, TEAL)
    ax.text(0.515, 0.295, "Yes", fontsize=8, fontweight="bold", color=TEAL)

    _box(ax, 0.23, 0.20, 0.54, 0.07, "4. Release-Type Lock + NTI Flag + 1,639-Rule DDI Guard", fc="white", ec=CRIMSON)
    _arrow(ax, 0.5, 0.20, 0.5, 0.14)

    _box(ax, 0.18, 0.07, 0.64, 0.07, "5. Jan Aushadhi & Online Prices + 6-Lang Neural Voice + Save Record", fc=LIGHT_TEAL, ec=TEAL)
    _arrow(ax, 0.5, 0.07, 0.5, 0.03)
    ax.add_patch(patches.Circle((0.5, 0.02), 0.015, facecolor=NAVY))

    fig.tight_layout()
    fig.savefig(DIAG_DIR / "03_activity_diagram.png", dpi=300)
    plt.close(fig)


def make_waterfall_diagram():
    fig, ax = plt.subplots(figsize=(11, 6.5), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.set_title("Medicap — Waterfall Software Development Life Cycle (SDLC) Model", fontsize=13.5, fontweight="bold", color=NAVY, pad=12)

    phases = [
        ("1. Requirements Analysis", "Price disparity, DDI risks, rural offline\nneeds, ER Break-Glass privacy"),
        ("2. System & Zero-Trust Design", "Multi-role RBAC, AES-256-GCM Vault,\nCRDT Vector Clocks, Canva UI System"),
        ("3. Data & ML Model Training", "257,153 Indian Meds, 3,152 Jan Aushadhi,\n1,639 DDI pairs, spaCy NER & Offline SLM"),
        ("4. Full-Stack Implementation", "FastAPI Vision (:8000), Node Gateway (:4000),\nReact PWA (:5173), Kotlin Android APK"),
        ("5. Integration & E2E Testing", "Automated E2E suite, RBAC 401/403,\nSHA-256 chain & APK build verification"),
        ("6. Deployment & Maintenance", "PWA Service Worker offline cache,\nHot-reloadable models & Git versioning"),
    ]
    colors = ["#1D868B", "#166E73", "#12585C", "#122B41", "#1E3A5F", "#2B4C7E"]
    for i, (title, desc) in enumerate(phases):
        x = 0.04 + i * 0.145
        y = 0.78 - i * 0.135
        _box(ax, x, y, 0.25, 0.11, f"{title}\n{desc}", fc=colors[i], ec=NAVY, tc="white", fs=7.8)
        if i < len(phases) - 1:
            _arrow(ax, x + 0.16, y, x + 0.16, y - 0.025, NAVY)

    fig.tight_layout()
    fig.savefig(DIAG_DIR / "04_waterfall_model.png", dpi=300)
    plt.close(fig)


def make_architecture_diagram():
    fig, ax = plt.subplots(figsize=(11, 6.5), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.set_title("Medicap — Production System Architecture", fontsize=14, fontweight="bold", color=NAVY, pad=12)

    _box(ax, 0.05, 0.75, 0.40, 0.16, "React 18 + Tailwind Clinical PWA (:5173)\nIndexedDB + Service Worker Offline Cache\nCanva UI • 6 Languages • Leaflet Map", fc=LIGHT_TEAL, ec=TEAL, fs=8.5)
    _box(ax, 0.55, 0.75, 0.40, 0.16, "Kotlin + Jetpack Compose Android APK\nCameraX + Gallery Upload + Room SQLite\nNearby Connections P2P + Lock-Screen QR", fc=LIGHT_TEAL, ec=TEAL, fs=8.5)

    _box(ax, 0.05, 0.42, 0.42, 0.20, "Node.js Zero-Trust API Gateway (:4000)\nJWT + Refresh + PIN Auth (PATIENT/DOC/ASHA)\nAES-256-GCM Break-Glass (30-Min Token)\nSHA-256 Audit Ledger • CRDT Vector Sync", fc="white", ec=CRIMSON, fs=8.3)
    _box(ax, 0.53, 0.42, 0.42, 0.20, "FastAPI Clinical Vision Engine (:8000)\nOpenCV Glare Removal + PP-OCRv4 ONNX\nCustom spaCy NER + Offline Clinical SLM\nNeural Edge-TTS (6 Langs) + Price Compare", fc="white", ec=TEAL, fs=8.3)

    _box(ax, 0.08, 0.10, 0.36, 0.18, "Persistent Stores\nstore.json (Vaults, Users, Audit, CRDT)\nmedicines.db (49.45 MB: 257k+ Meds,\n12,829 Salts, 1,639 DDI Rules)", fc="#F8FAFC", ec=NAVY, fs=8)
    _box(ax, 0.56, 0.10, 0.36, 0.18, "External Cloud APIs (Best-Effort)\nNIH RxNorm & OpenFDA Drug Labels\nOpenStreetMap Overpass Pharmacy API\n1mg / PharmEasy / Flipkart / Amazon", fc="#F8FAFC", ec=SLATE, fs=8)

    _arrow(ax, 0.25, 0.75, 0.25, 0.62)
    _arrow(ax, 0.25, 0.75, 0.70, 0.62)
    _arrow(ax, 0.75, 0.75, 0.75, 0.62)
    _arrow(ax, 0.75, 0.75, 0.30, 0.62)
    _arrow(ax, 0.26, 0.42, 0.26, 0.28)
    _arrow(ax, 0.74, 0.42, 0.28, 0.28)
    _arrow(ax, 0.74, 0.42, 0.74, 0.28)

    fig.tight_layout()
    fig.savefig(DIAG_DIR / "05_system_architecture.png", dpi=300)
    plt.close(fig)


def make_class_diagram():
    fig, ax = plt.subplots(figsize=(12, 7.5), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    ax.set_title("Medicap — UML Class Diagram", fontsize=14, fontweight="bold", color=NAVY, pad=12)

    classes = [
        (0.38, 0.72, 0.24, 0.22, "User (Base)", "+id: String\n+role: RoleEnum\n+name: String\n+email: String\n+verifyPin(): Boolean"),
        (0.05, 0.40, 0.25, 0.22, "Patient : User", "+bloodGroup: String\n+allergies: List\n+qrToken: String\n+saveMedicalRecord()\n+updateAesVault()"),
        (0.38, 0.40, 0.24, 0.22, "Doctor : User", "+nmcRegId: String\n+hospital: String\n+signingPrivateKey: PEM\n+issueSignedRx()\n+executeBreakGlass()"),
        (0.71, 0.40, 0.25, 0.22, "AshaWorker : User", "+phcCenter: String\n+villageCluster: String\n+logVillageTriage()\n+syncCrdtDeltas()"),
        (0.05, 0.08, 0.25, 0.22, "ClinicalVisionEngine", "+preprocessGlare()\n+runPpOcrV4()\n+match257kDb()\n+checkDdi1639()\n+synthesizeNeuralTts()"),
        (0.38, 0.08, 0.24, 0.22, "BreakGlassVault", "+patientId: String\n+aesCiphertext: Blob\n+issue30MinToken()\n+appendSha256Audit()\n+verifyAuditChain()"),
        (0.71, 0.08, 0.25, 0.22, "CrdtSyncEngine", "+vectorClock: Map\n+hlcTimestamp: Long\n+compareClocks()\n+mergeDeltas()"),
    ]
    for x, y, w, h, title, body in classes:
        _box(ax, x, y + h - 0.05, w, 0.05, title, fc=NAVY, ec=NAVY, tc="white", fs=8.5)
        _box(ax, x, y, w, h - 0.05, body, fc="white", ec=NAVY, tc=NAVY, fs=7.5, bold=False)

    # Inheritance & associations
    _arrow(ax, 0.17, 0.62, 0.44, 0.72, TEAL)
    _arrow(ax, 0.50, 0.62, 0.50, 0.72, TEAL)
    _arrow(ax, 0.83, 0.62, 0.56, 0.72, TEAL)
    _arrow(ax, 0.17, 0.40, 0.17, 0.30, SLATE)
    _arrow(ax, 0.50, 0.40, 0.50, 0.30, CRIMSON)
    _arrow(ax, 0.83, 0.40, 0.83, 0.30, SLATE)

    fig.tight_layout()
    fig.savefig(DIAG_DIR / "06_class_diagram.png", dpi=300)
    plt.close(fig)


def build_docx_report():
    doc = Document()

    def add_centered(text, size=12, bold=False, color=NAVY, space_before=0, space_after=6):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(space_before)
        p.paragraph_format.space_after = Pt(space_after)
        r = p.add_run(text)
        r.bold = bold
        r.font.size = Pt(size)
        hx = color.lstrip("#")
        r.font.color.rgb = RGBColor(int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16))
        return p

    def add_heading(text, level=1):
        h = doc.add_heading(text, level=level)
        for run in h.runs:
            run.font.color.rgb = RGBColor(0x12, 0x2B, 0x41) if level == 1 else RGBColor(0x1D, 0x86, 0x8B)

    # ==================== 1. COVER / TITLE PAGE (RGPV / SISTec-R) ====================
    add_centered('“Medicap: Offline-First Clinical Intelligence & Zero-Trust Health Mesh”', size=18, bold=True, color=TEAL, space_before=24)
    add_centered("A Major Project Report", size=14, bold=True, color=NAVY, space_before=8)
    add_centered(
        "Submitted in Partial Fulfillment of requirements for the Award of Degree of\n"
        "Bachelor of Technology in Computer Science & Engineering\nSubmitted to",
        size=11, color=SLATE, space_before=8,
    )
    add_centered("RAJIV GANDHI PROUDYOGIKI VISHWAVIDYALAYA, BHOPAL (M.P.)", size=14, bold=True, color=NAVY, space_before=16)
    add_centered("Submitted By", size=11, bold=True, color=SLATE, space_before=18)
    add_centered("Prabhat Kurmi (0537CS231083)", size=13, bold=True, color=NAVY, space_before=4)
    add_centered("Under the guidance of\nProf. Tanushree Dholpuriya\nAs per Allotted by College", size=11, color=SLATE, space_before=14)
    add_centered(
        "DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING\n"
        "SAGAR INSTITUTE OF SCIENCE, TECHNOLOGY & RESEARCH (SISTec-R), BHOPAL\n"
        "Session: Nov 2026",
        size=12, bold=True, color=NAVY, space_before=28,
    )
    doc.add_page_break()

    # ==================== 2. CERTIFICATE ====================
    add_centered("SAGAR INSTITUTE OF SCIENCE, TECHNOLOGY & RESEARCH, BHOPAL", size=13, bold=True, color=NAVY, space_before=12)
    add_centered("Department of Computer Science & Engineering", size=11, bold=True, color=TEAL)
    add_centered("CERTIFICATE", size=16, bold=True, color=NAVY, space_before=18, space_after=18)
    doc.add_paragraph(
        'This is to certify that the Major Project entitled “Medicap: Offline-First Clinical Intelligence & Zero-Trust Health Mesh” '
        'submitted to Rajiv Gandhi Proudyogiki Vishwavidyalaya, Bhopal (M.P.) by Prabhat Kurmi (Enroll No: 0537CS231083), '
        'is a partial fulfillment of the requirement for the award of degree of Bachelor of Technology in Computer Science & Engineering. '
        'The matter embodied is the actual work done under my supervision.'
    )
    t_cert = doc.add_table(rows=2, cols=3)
    t_cert.rows[0].cells[0].text = "\n\nProf. Tanushree Dholpuriya\n(Guide)"
    t_cert.rows[0].cells[1].text = "\n\nProf. Ajit Kumar Shrivastava\n(HOD, CSE)"
    t_cert.rows[0].cells[2].text = "\n\nDr. Jyoti Deshmukh\n(Principal)"
    doc.add_page_break()

    # ==================== 3. APPROVAL CERTIFICATE ====================
    add_centered("SAGAR INSTITUTE OF SCIENCE, TECHNOLOGY & RESEARCH, BHOPAL", size=13, bold=True, color=NAVY, space_before=12)
    add_centered("Department of Computer Science & Engineering", size=11, bold=True, color=TEAL)
    add_centered("APPROVAL CERTIFICATE", size=16, bold=True, color=NAVY, space_before=18, space_after=18)
    doc.add_paragraph(
        'This Major project work entitled “Medicap: Offline-First Clinical Intelligence & Zero-Trust Health Mesh” '
        'being submitted by Prabhat Kurmi (Roll No.: 0537CS231083) is approved for the award of degree of '
        'Bachelor of Technology in Computer Science and Engineering.'
    )
    t_app = doc.add_table(rows=1, cols=2)
    t_app.rows[0].cells[0].text = "\n\nInternal Examiner\nDate:"
    t_app.rows[0].cells[1].text = "\n\nExternal Examiner\nDate:"
    doc.add_page_break()

    # ==================== 4. CANDIDATE DECLARATION ====================
    add_centered("SAGAR INSTITUTE OF SCIENCE, TECHNOLOGY & RESEARCH, BHOPAL", size=13, bold=True, color=NAVY, space_before=12)
    add_centered("Department of Computer Science & Engineering", size=11, bold=True, color=TEAL)
    add_centered("CANDIDATE DECLARATION", size=16, bold=True, color=NAVY, space_before=18, space_after=18)
    doc.add_paragraph(
        'I, Prabhat Kurmi (Roll No.: 0537CS231083), student of Bachelor of Technology in Computer Science & Engineering, '
        'Sagar Institute of Science, Technology & Research, Bhopal (M.P.), hereby declare that the work presented in this '
        'Major Project “Medicap” is the outcome of my own work, is bonafide and correct to the best of my knowledge and '
        'has been carried out taking care of Engineering Ethics. The work presented does not infringe any patented work '
        'and has not been submitted to any other university for the award of any degree.'
    )
    doc.add_paragraph("\nDate:\nPrabhat Kurmi (0537CS231083)")
    doc.add_page_break()

    # ==================== 5. ACKNOWLEDGEMENT ====================
    add_centered("ACKNOWLEDGEMENT", size=16, bold=True, color=NAVY, space_before=12, space_after=16)
    doc.add_paragraph(
        "This project work is the result of guidance and support of various people at SISTec-R without whom all our effort "
        "would have been directionless. We express our ardent gratitude to our guide, Prof. Tanushree Dholpuriya, Department "
        "of Computer Science & Engineering, SISTec-R Bhopal, and Prof. Ajit Kumar Shrivastava, HOD, CSE, SISTec-R Bhopal, "
        "for their constant encouragement. We also express heartfelt gratitude to Principal Dr. Jyoti Deshmukh for valuable "
        "suggestions and resources, and to our parents for their unwavering support."
    )
    doc.add_paragraph("\nPrabhat Kurmi (0537CS231083)")
    doc.add_page_break()

    # ==================== CHAPTER 1: INTRODUCTION ====================
    add_heading("CHAPTER 1: INTRODUCTION", 1)
    add_heading("1.1 Project Overview", 2)
    doc.add_paragraph(
        "Medicap (system architecture code-named ArogyaMesh) is an offline-first, zero-trust clinical intelligence, "
        "generic medicine optimizer, and vernacular prescription platform built across Web PWA (React 18 + Tailwind), "
        "Native Android (Kotlin + Jetpack Compose APK), FastAPI ML Vision Engine, and Node.js API Gateway."
    )
    add_heading("1.2 Problem Statement", 2)
    doc.add_paragraph(
        "Indian patients face four critical healthcare challenges: (1) medicine price exploitation due to lack of chemical "
        "salt awareness versus 50%–85% cheaper Jan Aushadhi generics; (2) dangerous drug-drug interactions (DDIs) and "
        "confusing English medical abbreviations (1-0-1, BD, HS, SOS) and lab reports; (3) rural clinic connectivity "
        "blackouts causing triage data loss; and (4) emergency room (ER) blindness for unconscious patients versus privacy."
    )
    add_heading("1.3 Objectives & Core Motivation", 2)
    for obj in [
        "Extract active chemical salts, strengths, and release profiles (IR vs SR/ER) from shiny blister packs using OpenCV + PP-OCRv4 + Custom spaCy NER.",
        "Match deterministically across 257,153+ Indian medicines and 3,152+ Jan Aushadhi generics with NTI guardrails and online price comparison (1mg, PharmEasy, Flipkart Health+, Amazon Pharmacy).",
        "Provide 6-language Neural Voice explanations (EN, HI, BN, TA, MR, TE) with toggleable transcripts and an Offline Clinical SLM.",
        "Enable offline-first rural triage via CRDT Vector Clocks & Android Nearby Connections P2P mesh, plus AES-256-GCM 30-minute Break-Glass emergency vaults.",
    ]:
        doc.add_paragraph(obj, style="List Bullet")
    add_heading("1.4 Applications", 2)
    doc.add_paragraph(
        "Designed for Patients & Families, Emergency Room (ER) Trauma Doctors, Rural ASHA Health Workers, and Primary Health Centers (PHCs)."
    )

    # ==================== CHAPTER 2: REQUIREMENT ANALYSIS ====================
    add_heading("CHAPTER 2: REQUIREMENT ANALYSIS", 1)
    add_heading("2.1 Team Responsibility Matrix", 2)
    t_team = doc.add_table(rows=4, cols=4)
    for idx, hdr in enumerate(["S.No.", "Name", "Role", "Responsibilities"]):
        t_team.rows[0].cells[idx].text = hdr
    rows_team = [
        ("1", "Prabhat Kurmi", "Full-Stack & AI Lead", "FastAPI Vision, PP-OCRv4, spaCy NER, Offline SLM, React PWA & Android APK"),
        ("2", "Prabhat Kurmi", "Database & Security Architect", "257k+ SQLite medicines.db, 1,639 DDI Rules, AES-256-GCM Break-Glass & SHA-256 Audit"),
        ("3", "Prabhat Kurmi", "P2P Sync & Testing", "CRDT Vector-Clock Sync, Nearby Connections P2P, E2E Verification & Documentation"),
    ]
    for r_i, row_vals in enumerate(rows_team, start=1):
        for c_i, val in enumerate(row_vals):
            t_team.rows[r_i].cells[c_i].text = val

    add_heading("2.2 Gantt Chart (12-Week Execution)", 2)
    t_gantt = doc.add_table(rows=6, cols=5)
    for idx, hdr in enumerate(["Phase", "Weeks 1-3", "Weeks 4-6", "Weeks 7-9", "Weeks 10-12"]):
        t_gantt.rows[0].cells[idx].text = hdr
    g_rows = [
        ("Planning & Requirements", "████", "", "", ""),
        ("Architecture & Canva UI", "██", "████", "", ""),
        ("257k DB & ML Training", "", "████", "██", ""),
        ("Web PWA & Android APK", "", "", "████", "██"),
        ("E2E Testing & Report", "", "", "", "████"),
    ]
    for r_i, row_vals in enumerate(g_rows, start=1):
        for c_i, val in enumerate(row_vals):
            t_gantt.rows[r_i].cells[c_i].text = val

    add_heading("2.3 Functional & Non-Functional Requirements", 2)
    for req in [
        "Patient Console: Strip OCR scanner (Camera + Gallery), Lab/Rx reader, Family Cabinet, Monthly Savings Analytics, Shareable Treatment UID & QR, Govt Schemes.",
        "ER Doctor Console: Verified NMC login, 30-Minute Break-Glass QR scanner, Patient UID History lookup, Ed25519 Signed Prescription Builder with live DDI alerts, SHA-256 Audit Explorer.",
        "ASHA Worker Console: Offline village patient triage queue and Nearby Connections P2P CRDT delta synchronization.",
        "Non-Functional: Zero-Trust JWT + RBAC (401/403), AES-256-GCM client encryption, <8 GB RAM footprint, offline PWA Service Worker + Room SQLite.",
    ]:
        doc.add_paragraph(req, style="List Bullet")

    # ==================== CHAPTER 3: DESIGNING & METHODOLOGY ====================
    add_heading("CHAPTER 3: DESIGNING & METHODOLOGY", 1)
    add_heading("3.1 Waterfall SDLC Methodology", 2)
    doc.add_paragraph("Medicap follows the 6-phase Waterfall SDLC model for deterministic clinical safety and verification.")
    doc.add_picture(str(DIAG_DIR / "04_waterfall_model.png"), width=Inches(6.2))

    add_heading("3.2 System Architecture", 2)
    doc.add_picture(str(DIAG_DIR / "05_system_architecture.png"), width=Inches(6.2))

    add_heading("3.3 Use Case Diagram", 2)
    doc.add_picture(str(DIAG_DIR / "01_use_case_diagram.png"), width=Inches(6.2))

    add_heading("3.4 UML Class Diagram", 2)
    doc.add_picture(str(DIAG_DIR / "06_class_diagram.png"), width=Inches(6.2))

    add_heading("3.5 Activity Diagram", 2)
    doc.add_picture(str(DIAG_DIR / "03_activity_diagram.png"), width=Inches(5.6))

    add_heading("3.6 Database Design (Chen Notation ER Diagram)", 2)
    doc.add_paragraph(
        "The database schema is modeled in strict Chen Notation with Strong Entities (rectangles), Weak Entities "
        "(double rectangles), Relationships (diamonds with 1/N/M cardinalities), and Attributes (ovals with underlined PKs)."
    )
    doc.add_picture(str(DIAG_DIR / "02_er_diagram.png"), width=Inches(6.3))

    # ==================== CHAPTER 4: IMPLEMENTATION & RESULTS ====================
    add_heading("CHAPTER 4: IMPLEMENTATION AND RESULTS ANALYSIS", 1)
    add_heading("4.1 Technology Used", 2)
    for tech in [
        "Frontend Web PWA: React 18, Vite, Tailwind CSS, Leaflet + OpenStreetMap, IndexedDB, PWA Service Worker.",
        "Native Android App: Kotlin 2.0, Jetpack Compose Material 3, CameraX, Room SQLite, Google Nearby Connections, ZXing QR.",
        "ML & Vision Backend: Python 3.12, FastAPI, OpenCV, RapidOCR (PP-OCRv4 ONNX), custom spaCy NER, Offline Clinical SLM, Edge-TTS.",
        "API Gateway & Security: Node.js 20, Express, JWT + bcryptjs, AES-256-GCM, Ed25519, SHA-256 Hash-Chained Audit, CRDT Vector Clocks.",
    ]:
        doc.add_paragraph(tech, style="List Bullet")

    add_heading("4.2 Database & Verification Results", 2)
    doc.add_paragraph(
        "Ingested 257,153 Indian medicines, 12,829 canonical salts, 3,152 Jan Aushadhi generics, and 1,639 DDI rules "
        "into medicines.db (49.45 MB). All E2E integration tests, RBAC checks, Vite production builds, and Android Gradle "
        "APK compilation (app-debug.apk, 18 MB) passed cleanly."
    )

    # ==================== CHAPTER 5: CONCLUSION & FUTURE SCOPE ====================
    add_heading("CHAPTER 5: CONCLUSION & FUTURE SCOPE", 1)
    doc.add_paragraph(
        "Medicap successfully bridges generic medicine price transparency, multilingual clinical guidance, offline-first "
        "rural triage, and zero-trust emergency medical access in one unified Web and Android platform."
    )
    add_heading("5.1 Future Scope", 2)
    doc.add_paragraph(
        "Future expansions include ABDM (Ayushman Bharat Digital Mission) sandbox certification, on-device Piper neural TTS "
        "bundling for zero-internet audio, and GS1 DataMatrix 2D barcode strip scanning."
    )

    doc.save(DOCX_PATH)
    print(f"[OK] Saved RGPV/SISTec-R Major Project Report DOCX to {DOCX_PATH} ({DOCX_PATH.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    make_use_case_diagram()
    make_er_diagram()
    make_activity_diagram()
    make_waterfall_diagram()
    make_architecture_diagram()
    make_class_diagram()
    build_docx_report()
