# AGENTS.md

## Frontend design

Read [DESIGN.md](DESIGN.md) before planning, changing, or reviewing frontend UI. Read [PRODUCT.md](PRODUCT.md) for product and audience constraints and [docs/UI-Audit.md](docs/UI-Audit.md) for route coverage and release checks.

- Use the shared site header, route navigation, focus treatment, fields, buttons, and virtual-taka formatter. Use the marketplace as the reference for public records and the matching workspace for account routes.
- Give both public entry paths equal visual weight. Keep demo artwork and simulated figures clearly identified. Use the shared funding bar with readable percentages and amounts.
- Follow the motion and reduced-motion rules. Verify transitions in actual browser frames using mouse or touch and keyboard where applicable.
- Update DESIGN.md and the relevant route evidence in the same change when a durable design rule changes. Include routes, viewports, states, and verification gaps in the handoff.
- Build and lint the client. Render changed flows on phone and desktop and verify keyboard focus and the loading, empty, validation, permission, and success states that matter to the change.
