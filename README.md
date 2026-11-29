# PropertySphere

PropertySphere is a synthetic rental workspace for prospective tenants, tenants, brokers, owners, facility managers and administrators.

![PropertySphere rental catalogue](docs/images/explore.png)

## Run locally

Use Node.js 20.9+ and npm. In the project folder:

```powershell
npm.cmd ci
pwsh -File ops/start-local.ps1
```

Open [PropertySphere](http://127.0.0.1:4428/). The loopback demo uses embedded PostgreSQL and stores data in `.data/propertysphere`. It seeds four listings in Bengaluru and one existing lease. Set `PROPERTYSPHERE_EPHEMERAL=1` for a disposable instance. The schema is loaded on startup from [db/schema.sql](db/schema.sql).

Open the account menu and sign out before moving to the next role in this walkthrough.

1. Sign in as **Prospective tenant** (username: `prospect`). Find **Olive Court**, open the listing and request a visit or submit an application.
2. Switch to **Broker**, open **Applications**, and schedule the visit or approve the application.
3. As **Prospective tenant**, accept the sample terms. Switch to **Property owner** and activate the lease. Approval alone does not create rent, a deposit or a lease document.
4. Switch back to **Prospective tenant**, open **Tenancy**, download the sample agreement, and simulate the deposit payment.
5. Switch to **Active tenant** and create a repair request under **Maintenance**. As **Facility manager**, assign and resolve the request.
6. Property owners can pause listings, review portfolio indicators and renew eligible leases.

The local launcher generates a different password for each account in the ignored `.data/local-accounts.json` file. Choose your role on the sign-in form, then use the username and matching password from that file. Signed-in workspaces show sections for the account role. The application requires passwords by default. `DEMO_MODE=1` explicitly enables the password-free loopback test mode. Sessions use hashed tokens, rotation and revocation. Access to lease documents, charges and repairs depends on the account's record relationship.

## Services and checks

1. Copy [.env.example](.env.example) to `.env` and replace all placeholders before starting the stack.
2. Run `docker compose up --build -d` and `docker compose ps`.
3. For native PostgreSQL without Compose, set `DATABASE_URL`. To use FastAPI set `PROCESSING_URL` and `SERVICE_KEY`. The portable demo falls back to local calculations.

```bash
npm test
npm run build
python -m pip install -r services/processing/requirements.txt
python -m pytest -q services/processing
npx playwright install chromium
npm run test:e2e
```

Set `TEST_DATABASE_URL` only to a fresh disposable PostgreSQL database. Tests create and mutate synthetic records. On Windows the browser suite also supports `BROWSER_CHANNEL=msedge`. It launches a disposable app on port 4430.

- [Architecture diagrams and data model](docs/architecture.md)
- [OpenAPI specification](docs/openapi.json) and [Postman collection](docs/propertysphere.postman_collection.json)
- [Deployment and incident procedures](docs/operations.md)

## Demo scope

The platform stores synthetic agreements as downloadable text. It uses simulated payments and an audit-driven worker that records local notification events. External object storage, a payment provider, e-signature and external notification delivery are pending. OpenStreetMap links display the approximate neighborhoods of the fictional portfolio. Docker manifests and a GitHub Actions workflow are included. Public hosting and hosted CI/CD require separate execution.

Listing images are illustrative. Sources are Unsplash images [hero](https://images.unsplash.com/photo-1600607687939-ce8a6c25118c), [Olive Court](https://images.unsplash.com/photo-1600210492486-724fe5c67fb0), [Canopy House](https://images.unsplash.com/photo-1560448204-e02f11c3d0e2), [Terrace Commons](https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3), and [Avenue Studios](https://images.unsplash.com/photo-1484154218962-a197022b5858).
