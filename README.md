<p align="center">
  <img src="custom_components/integration_tracker/brand/logo.png" alt="Integration Tracker" width="420">
</p>

# Integration Tracker

[![Quality Gate](https://sonar.alves-dev.com/api/project_badges/measure?project=ha-integration-tracker&metric=alert_status)](https://sonar.alves-dev.com/dashboard?id=ha-integration-tracker)
[![Coverage](https://sonar.alves-dev.com/api/project_badges/measure?project=ha-integration-tracker&metric=coverage)](https://sonar.alves-dev.com/dashboard?id=ha-integration-tracker)
![Version](https://img.shields.io/badge/Version-2026.12.0-41BDF5?style=flat-square)
![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2025.1%2B-41BDF5?logo=homeassistant)

Integration Tracker is a Home Assistant custom integration for understanding and maintaining repositories installed through HACS or the Home Assistant Marketplace. It keeps the context the community store does not own: why a repository is installed, where it is used, how useful it has been, and when it should be reviewed again.

HACS or Marketplace remains responsible for installation and updates. Integration Tracker maintains a separate historical registry, so notes and review history remain available after an uninstall and return when the same repository is installed again.

## Features

- Discovers loaded Home Assistant Core integrations plus Marketplace or HACS integrations, plugins, themes, scripts, and other repository categories.
- Keeps a persistent record of installed and uninstalled repositories.
- Provides ratings from one to three stars, lifecycle statuses, multiline notes, and reusable tags.
- Tracks manual usages with optional Home Assistant or external links.
- Detects likely usage in integrations, dashboards, automations, scripts, scenes, blueprints,
  themes, and Lovelace resources when Home Assistant exposes the source.
- Records every review and highlights items that are overdue or have never been reviewed.
- Searches names, repositories, notes, tags, and usage names.
- Filters by installation, status, rating, review state, source, category, and tags.
- Sorts by name, rating, status, review date, discovery date, usage count, or installation state.
- Exposes an administrator-only panel in the Home Assistant sidebar.

## Visual tour

The short demo below shows the administrator panel, the integration detail view,
provider metadata, update availability, tag chips, and the usage/review sections.

![Integration Tracker inventory overview](docs/demos/generated/integration-tracker-overview.png)

![Integration Tracker detail panel](docs/demos/generated/integration-tracker.gif)

[Open the static screenshot](docs/demos/generated/integration-tracker.png) ·
[Watch the WebM recording](docs/demos/generated/integration-tracker.webm)

## Requirements

- Home Assistant 2025.1.0 or newer.
- HACS installed and configured for repository discovery on older Home Assistant versions, or Marketplace enabled on Home Assistant 2026.11 and newer.
- An administrator account to use the panel and its API.

If HACS or Marketplace is temporarily unavailable, Integration Tracker preserves the registry and reports the synchronization error. Repositories are marked as uninstalled only after the active store returns a successful complete snapshot.

## Marketplace availability

![Marketplace](https://img.shields.io/badge/Marketplace-Default%20Repository-18BC9C?style=flat-square)

Integration Tracker is available in Marketplace's default catalog. Search for **Integration Tracker** in Marketplace to install it. On older Home Assistant versions, the same repository is available through HACS.

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=alves-dev&repository=ha-integration-tracker&category=integration)

## Installation

### Marketplace or HACS

1. Open Marketplace, or open HACS on older Home Assistant versions.
2. Search for **Integration Tracker** and install it.
3. Restart Home Assistant.
4. Open **Settings → Devices & services → Add integration** and select **Integration Tracker**.

### Manual installation

1. Download the latest release.
2. Copy `custom_components/integration_tracker` into the `custom_components` directory in your Home Assistant configuration.
3. Restart Home Assistant.
4. Add **Integration Tracker** from **Settings → Devices & services**.

## Normal operation

Open **Integration Tracker** from the sidebar. The integration synchronizes at setup, retries after Marketplace startup when necessary, and refreshes every six hours. By default it lists only community-store repositories; use the Integration Tracker options to include configured Home Assistant Core integrations. Use **Sync now** after installing or removing repositories when you want the panel updated immediately.

Select a row to edit tracking data, manage known usages, inspect detected usage
candidates, open the repository, or mark the item as reviewed. Detected candidates
can be confirmed, ignored, or converted into manual usages. Use **Refresh usages**
for one item or filter the registry by usage source, state, and confidence. Set the global review
interval from the integration's **Configure** action in **Settings → Devices &
services**. The default is 90 days.

Only administrator users can see the panel or call its WebSocket operations.

## Technical documentation

- [Architecture and data ownership](docs/architecture.md)
- [WebSocket API](docs/api.md)
- [Compatibility](docs/compatibility.md)
- [Development and testing](docs/development.md)
- [Reproducible visual demo](docs/demos/source/integration-tracker.yaml)

## License

Integration Tracker is available under the [MIT License](LICENSE).
