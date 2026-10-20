# Sidra environment files

- `../branding.json` defines canonical product identity and shared brand constants.
- `development.env` contains local development defaults.
- `production.env.example` lists the production configuration keys and safe placeholders.
- `production.env` is a local working copy and is ignored by Git. Keep real credentials in Railway's secret variables, not in this file or in source control.

The checked-in production example is not ready to deploy while any `__SET_IN_SECRET_MANAGER__`, `__SET_IN_RAILWAY__`, or `__SET_BY_RELEASE_PIPELINE__` value remains. Set those values in Railway for the matching service. Replace the example domain values only if the production DNS plan changes from `onsidra.com`.
