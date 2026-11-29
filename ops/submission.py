from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

root = Path(__file__).resolve().parents[1]
evidence = root / "output" / "evidence"
target = root / "output" / "pdf" / "PropertySphere-submission.pdf"
target.parent.mkdir(parents=True, exist_ok=True)
ink = colors.HexColor("#202b3f")
accent = colors.HexColor("#174e50")
light = colors.HexColor("#edf4f2")
muted = colors.HexColor("#536176")
styles = {}
for key, font, size, leading, color in [
    ("kicker", "Helvetica-Bold", 10, 14, accent),
    ("title", "Helvetica-Bold", 34, 38, ink),
    ("head", "Helvetica-Bold", 22, 26, ink),
    ("sub", "Helvetica-Bold", 12, 16, accent),
    ("body", "Helvetica", 10.5, 15, ink),
    ("small", "Helvetica", 9, 12, muted),
    ("white", "Helvetica-Bold", 9, 12, colors.white),
]:
    styles[key] = ParagraphStyle(key, fontName=font, fontSize=size, leading=leading, textColor=color, spaceAfter=7)
story = []

def p(value, style="body"):
    story.append(Paragraph(value, styles[style]))

def page(kicker, heading):
    story.append(PageBreak())
    p(kicker, "kicker")
    p(heading, "head")

def table(headers, items, widths):
    rows = [[Paragraph(value, styles["white"]) for value in headers]]
    rows += [[Paragraph(value, styles["small"]) for value in item] for item in items]
    view = Table(rows, colWidths=widths, repeatRows=1)
    view.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), accent),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [light, colors.white]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(view)
    story.append(Spacer(1, 12))

def picture(name, caption):
    file = evidence / name
    if not file.exists():
        p("Screenshot pending.", "small")
        return
    width, height = ImageReader(str(file)).getSize()
    scale = min(485 / width, 280 / height)
    story.append(Image(str(file), width=width * scale, height=height * scale))
    p(caption, "small")

p("LOCAL ASSESSMENT PACKAGE", "kicker")
p("PropertySphere", "title")
p("Rental search and tenancy management", "head")
p("A synthetic property platform for listings, inquiries, visits, applications, leases, rent, deposits and maintenance requests.")
table(["Deliverable", "Location"], [
    ("Project", r"D:\PropertySphere"),
    ("Local preview", "http://127.0.0.1:4428/"),
    ("REST API", "http://127.0.0.1:4428/api/v1"),
    ("Evidence", "output/evidence"),
    ("Browser recording", "output/video/PropertySphere-preview.webm"),
], [155, 330])
p("Demonstration", "sub")
p("Apply for Olive Court as Prospective tenant. Switch to Broker and approve the application. Return to the applicant account to accept the sample terms. Property owner can then activate the lease. The tenant can download a sample agreement, view charges, and record a simulated deposit payment.")
p("Maintenance requests are attached to an active lease. The facility manager assigns and resolves them. The owner portal shows listing status, occupancy, arrears, maintenance costs and estimated values.", "small")
p("Local review uses fictional identities and no real payments or legal signatures. GitHub publication and public deployment are pending.", "small")

page("APPLICATION", "Explore and tenancy")
picture("explore.png", "The public catalogue supports neighborhood, bedroom, budget and radius filters.")
picture("tenancy.png", "The applicant can see the confirmed lease and simulated deposit payment after activation.")

page("ENGINEERING", "Lease consistency and verification")
p("Next.js serves the UI. Express owns authoritative records in PostgreSQL. FastAPI performs location search and portfolio calculations. Redis and BullMQ are configured for retryable notification recording.")
p("Approval and non-binding sample-term acceptance are distinct from lease activation. An activation or renewal locks the unit and checks the half-open date interval before writing. Lease, document, charges, deposit and audit updates commit together. Payment transactions lock the charge and enforce a globally unique reference.")
checks = []
for name, label in [
    ("build.txt", "Production build and TypeScript"),
    ("api-tests.txt", "API integration with embedded PostgreSQL"),
    ("postgres-tests.txt", "API integration with native PostgreSQL"),
    ("python-tests.txt", "FastAPI search and analytics tests"),
    ("browser-test.txt", "Browser application, contract, activation and payment"),
    ("restore.txt", "Native PostgreSQL backup restore"),
    ("compose-config.txt", "Docker Compose configuration parse"),
    ("npm-audit.txt", "Runtime npm dependency audit"),
]:
    checks.append((label, name if (evidence / name).exists() else "Evidence pending"))
table(["Verification", "Evidence file"], checks, [287, 198])
p("Architecture, ER and sequence diagrams are in docs/architecture.md. The repository also includes OpenAPI, Postman, deployment notes and incident drills.", "small")

page("ASSESSMENT MATRIX", "Local coverage and pending work")
table(["#", "Assessment", "Status"], [
    ("01", "Frontend", "Rental search, role-based applications, tenancy, listings and maintenance."),
    ("02", "API", "Listings, visits, inquiries, applications, leases, charges, payments and repairs."),
    ("03", "Database", "Relational schema, constraints and indexed lease intervals."),
    ("04", "Authorization", "Revocable sessions and relationship checks for records and documents."),
    ("05", "Property analytics", "Occupancy, arrears, maintenance and valuation at an assumed 6 percent gross yield."),
    ("06", "Geospatial search", "FastAPI radius calculation and area counts over a bounded catalogue."),
    ("07", "Rental lifecycle", "Approval, sample terms, activation, recurring rent, renewal and maintenance."),
    ("08", "Integrations", "Map links, simulated payment and local events. Object storage and provider sandboxes pending."),
    ("09", "Docker", "Compose services, health checks and Redis job worker. Runtime evidence pending."),
    ("10", "Collaboration", "Local history and review procedure. Hosted branch protection and PR evidence pending."),
    ("11", "CI/CD", "GitHub Actions build and test workflow. Hosted run, staging and release approval pending."),
    ("12", "Testing", "Lease conflict, authorization, duplicate requests, payments, deposits, renewal and maintenance."),
    ("13", "API docs", "OpenAPI and Postman files for implemented endpoints."),
    ("14", "Deployment", "TLS proxy config and local database restore. Public hosting and production controls pending."),
    ("15", "Incident drills", "Local regression scenarios and an operations runbook. Hosted incident evidence pending."),
], [32, 145, 308])

def footer(canvas, doc):
    width, height = doc.pagesize
    canvas.setFillColor(accent)
    canvas.rect(0, height - 10, width, 10, fill=1, stroke=0)
    canvas.setStrokeColor(light)
    canvas.line(55, 45, width - 55, 45)
    canvas.setFillColor(muted)
    canvas.setFont("Helvetica", 9)
    canvas.drawString(55, 30, "PropertySphere / Local review")
    canvas.drawRightString(width - 55, 30, str(doc.page))

doc = SimpleDocTemplate(str(target), pagesize=(595, 842), topMargin=48, bottomMargin=58, leftMargin=55, rightMargin=55, title="PropertySphere Submission")
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(target)
