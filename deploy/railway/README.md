# Railway deployment files

These Dockerfiles are configured to use the repository root as the build context. In each Railway service, set the Dockerfile path to the matching file below; paths are relative to the repository root.

| Service role | Dockerfile | Purpose |
| --- | --- | --- |
| Web app | `deploy/railway/app/Dockerfile` | Builds the Sidra web app and serves its static files. |
| Public edge | `deploy/railway/edge/Dockerfile` | Runs Caddy and serves/routs public traffic. |
| Admin console | `apps/admin/Dockerfile` | Runs the independent admin service on port `3020`; route `SIDRA_ADMIN_DOMAIN` to the edge. |
| Voice and video | `deploy/railway/livekit/Dockerfile` | Runs LiveKit with the Railway TCP port bridge. |
| Object storage | `deploy/railway/seaweedfs/Dockerfile` | Runs SeaweedFS and initializes Sidra buckets. |
| Rust service bundle | `deploy/railway/svc/Dockerfile` | Runs the bundled Sidra Rust services. |
| Profile sidecar | `deploy/railway/sidra/Dockerfile` | Runs profile services. |

Set production variables per service from `config/env/production.env.example`. Put credentials in Railway's secret-variable interface. `config/env/production.env` is a local-only working copy and is ignored by Git.

The production host convention in the example is under `onsidra.com`. Add the corresponding custom domains and DNS records in Railway and the DNS provider before routing production traffic. Set `SIDRA_ADMIN_DOMAIN=admin.onsidra.com` on the edge, set `SIDRA_ADMIN_UPSTREAM` to the admin service's Railway private hostname plus `:3020`, and make sure the separate admin service listens on port `3020`. This repository change prepares source and configuration; it does not create Railway services, domains, DNS records, secrets, or deploys.
