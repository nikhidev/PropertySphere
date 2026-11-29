# PropertySphere architecture

```mermaid
flowchart LR
  Browser --> Next["Next.js App Router"]
  Next --> API["Express REST API"]
  API --> DB["PostgreSQL / PGlite"]
  API --> Python["FastAPI location search and property indicators"]
  DB --> Worker["Notification record worker"]
  Worker <--> Redis["Redis / BullMQ"]
```

```mermaid
erDiagram
  ACCOUNTS ||--o{ SESSIONS : owns
  ACCOUNTS ||--o{ PROPERTIES : manages
  PROPERTIES ||--o{ UNITS : contains
  UNITS ||--o| LISTINGS : advertises
  UNITS ||--o{ INQUIRIES : receives
  UNITS ||--o{ APPLICATIONS : receives
  APPLICATIONS ||--o| LEASES : becomes
  LEASES ||--o{ CHARGES : bills
  CHARGES ||--o| PAYMENTS : settles
  LEASES ||--o{ MAINTENANCE : tracks
  LEASES ||--o| DOCUMENTS : produces
  ACCOUNTS ||--o{ AUDIT : performs
```

```mermaid
sequenceDiagram
  Prospect->>API: Submit application
  Broker->>API: Approve application
  Prospect->>API: Accept non-binding sample terms
  Owner->>API: Activate lease
  API->>PostgreSQL: Lock unit and check overlaps
  API->>PostgreSQL: Commit lease, charges, deposit, document and audit
  Tenant->>API: Pay charge with simulation reference
  API->>PostgreSQL: Lock charge and record payment once
```

Express owns authoritative records. FastAPI consumes bounded projections and does not store tenant details. PostgreSQL transactions take a unit row lock before any lease activation or renewal, then check half-open date intervals. Intake also checks the requested dates, but approval does not reserve the unit. A charge lock and unique payment reference make replay safe.

Rent and amounts use integer INR paise. Rent is charged for every commenced rental month relative to the start of the term, with no proration in this demo. The deposit is two monthly rents, charged once at activation. Overdue means an unpaid charge with due date before the database date. Estimated value is annual advertised rent divided by an assumed 6 percent gross yield. It is a synthetic scenario, and excludes transaction costs, market factors and vacancies. Occupancy uses current leases. Geospatial filtering uses Haversine distance for approximate straight-line distance and returns an area count.
