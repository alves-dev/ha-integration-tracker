# Changelog

All user-relevant changes are documented in this file.

## [2026.12.0] - 2026-12-18

### Changed

- Moved panel sorting from the `Sort` and `Direction` filters to clickable table
  headers with an ascending or descending indicator.
- Expanded the integration details dialog and separated manual usages from
  automatic detections.
- Replaced the textual installation state with themed check and close icons.
- Reworked tag editing into removable chips with Enter/comma support for adding tags.
- Kept tag removal controls visible without requiring hover.
- Added an update-available indicator when a newer installed version is reported.
- Made the `Known usages` section collapsible to keep the details view compact.
- Reworked the review panel into a visual status summary and history timeline.
- Added the next review date, state icons, and a collapsible history for review records.
- Added a reproducible panel demo with README GIF, PNG, and WebM assets.
- Added a branded README header and an inventory overview screenshot.

### Fixed

- Removed duplicated text in the `Last review` column when an item has never
  been reviewed.
- Marked automatic usage detections as experimental in the details dialog.
- Fixed Hassfest compatibility by ordering manifest keys and declaring the
  integration as Config Entry-only during YAML setup validation.

## [2026.11.0] - 2026-11-06

### Fixed

- Moved blueprint filesystem traversal to Home Assistant's executor so usage
  detection does not block the event loop.
- Switched Lovelace dashboard and resource detection to the active in-memory
  runtime and removed direct storage-file reads.

## [2026.10.1] - 2026-10-23

### Added

- Added automatic usage detection for configured integrations, dashboards,
  automations, scripts, and Lovelace resources.
- Added candidate confirmation, ignoring, and conversion to manual usage records.
- Preserved manual usage records during automatic reconciliation.

## [2026.10.0] - 2026-10-23

### Added

- Added Home Assistant Marketplace discovery for Home Assistant 2026.11 and newer.

### Changed

- Preserved existing `hacs:owner/repository` tracker identities during the Marketplace migration.
- Kept HACS discovery compatibility for older Home Assistant versions.
- Displayed the active installation store separately from the stable historical source identity.
- Added automatic Home Assistant brand icons and richer theme-aware status/category styling to the panel.
- Added optional, separately synchronized records for configured Home Assistant Core integrations.
- Improved icon resolution with the installed repository path and Home Assistant's authenticated brand route.

## [2026.9.1] - 2026-09-22

### Added

- Added Home Assistant repairs for never-reviewed and overdue tracked integrations.

### Changed

- Usage links now open in a new browser tab.
- Improved the review repair titles and descriptions in Home Assistant.
- Review repairs are now created individually for each affected integration.

## [2026.9.0] - 2026-09-17

### Added

- Added automatic discovery and persistent lifecycle tracking for installed HACS repositories.
- Added an administrator-only panel with summaries, search, filters, sorting, ratings, statuses, notes, tags, usages, and review history.
- Added manual and scheduled synchronization that preserves historical records when repositories are removed or reinstalled.
- Added a configurable review interval and calculated review states.
