const STATUS_LABELS = {
  active: "Active",
  testing: "Testing",
  unused: "Unused",
  replace: "Replace",
  archived: "Archived",
};

const REVIEW_LABELS = {
  up_to_date: "Up to date",
  needs_review: "Needs review",
  never_reviewed: "Never reviewed",
};

const USAGE_TYPES = [
  "dashboard",
  "card",
  "automation",
  "script",
  "integration",
  "resource",
  "theme",
  "blueprint",
  "other",
];

const USAGE_ICONS = {
  dashboard: "mdi:view-dashboard",
  card: "mdi:card",
  automation: "mdi:robot",
  script: "mdi:script-text",
  integration: "mdi:puzzle",
  resource: "mdi:script-text-outline",
  theme: "mdi:palette-outline",
  blueprint: "mdi:file-tree",
  other: "mdi:link",
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const option = (value, label, selected) =>
  `<option value="${escapeHtml(value)}" ${selected === value ? "selected" : ""}>${escapeHtml(label)}</option>`;

class IntegrationTrackerPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = undefined;
    this._loaded = false;
    this._loading = true;
    this._saving = false;
    this._settingsOpen = false;
    this._error = "";
    this._data = undefined;
    this._selectedId = undefined;
    this._editingUsageId = undefined;
    this._filters = {
      query: "",
      installation: "all",
      status: "all",
      rating: "all",
      review: "all",
      store: "all",
      category: "all",
      tags: "",
      usageSource: "all",
      usageState: "all",
      usageConfidence: "all",
      sort: "name",
      direction: "asc",
    };
  }

  set hass(value) {
    this._hass = value;
    if (!this._loaded && this.isConnected) {
      this._loaded = true;
      this.refresh();
    }
  }

  set panel(value) {
    this._panel = value;
  }

  connectedCallback() {
    if (!this._bound) {
      this.shadowRoot.addEventListener("click", (event) => this._handleClick(event));
      this.shadowRoot.addEventListener("input", (event) => this._handleInput(event));
      this.shadowRoot.addEventListener("change", (event) => this._handleInput(event));
      this.shadowRoot.addEventListener("keydown", (event) => this._handleKeydown(event));
      this.shadowRoot.addEventListener("submit", (event) => this._handleSubmit(event));
      this._bound = true;
    }
    this.render();
    if (this._hass && !this._loaded) {
      this._loaded = true;
      this.refresh();
    }
  }

  async refresh() {
    if (!this._hass) return;
    this._loading = !this._data;
    this._error = "";
    this.render();
    try {
      this._data = await this._hass.callWS({ type: "integration_tracker/list" });
      if (this._selectedId && !this.selectedItem) this._selectedId = undefined;
    } catch (error) {
      this._error = error?.message || String(error);
    } finally {
      this._loading = false;
      this.render();
    }
  }

  get selectedItem() {
    return this._data?.items.find((item) => item.id === this._selectedId);
  }

  _storeKey(item) {
    return item.provider_data?.store || item.source || "unknown";
  }

  _storeLabel(item) {
    const labels = { marketplace: "Marketplace", hacs: "HACS" };
    return labels[this._storeKey(item)] || this._storeKey(item).toUpperCase();
  }

  _categoryIcon(item) {
    const icons = {
      integration: "mdi:puzzle",
      plugin: "mdi:view-dashboard-outline",
      theme: "mdi:palette-outline",
      template: "mdi:code-braces",
    };
    return icons[item.category] || "mdi:puzzle-outline";
  }

  _statusClass(item) {
    if (!item.installed) return "muted";
    return item.status || "installed";
  }

  get filteredItems() {
    if (!this._data) return [];
    const query = this._filters.query.trim().toLocaleLowerCase();
    const wantedTags = this._filters.tags
      .split(",")
      .map((tag) => tag.trim().toLocaleLowerCase())
      .filter(Boolean);

    const items = this._data.items.filter((item) => {
      const searchable = [
        item.name,
        item.repository,
        item.notes,
        ...item.tags,
        ...item.usages.map((usage) => usage.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();
      if (query && !searchable.includes(query)) return false;
      if (this._filters.installation === "installed" && !item.installed) return false;
      if (this._filters.installation === "uninstalled" && item.installed) return false;
      if (this._filters.status === "none" && item.status) return false;
      if (
        !["all", "none"].includes(this._filters.status) &&
        item.status !== this._filters.status
      ) return false;
      if (this._filters.rating === "none" && item.rating !== null) return false;
      if (
        !["all", "none"].includes(this._filters.rating) &&
        item.rating !== Number(this._filters.rating)
      ) return false;
      if (this._filters.review !== "all" && item.review_state !== this._filters.review) return false;
      if (this._filters.store !== "all" && this._storeKey(item) !== this._filters.store) return false;
      if (this._filters.category !== "all" && item.category !== this._filters.category) return false;
      const usages = item.usages || [];
      if (this._filters.usageSource !== "all" && !usages.some((usage) => usage.source === this._filters.usageSource)) return false;
      if (this._filters.usageConfidence !== "all" && !usages.some((usage) => usage.confidence === this._filters.usageConfidence)) return false;
      if (this._filters.usageState !== "all" && !usages.some((usage) => {
        if (this._filters.usageState === "candidate") return usage.source === "detected" && !usage.confirmed && !usage.ignored && !usage.stale;
        if (this._filters.usageState === "confirmed") return usage.confirmed && !usage.stale;
        if (this._filters.usageState === "ignored") return usage.ignored;
        if (this._filters.usageState === "stale") return usage.stale;
        return false;
      })) return false;
      const itemTags = item.tags.map((tag) => tag.toLocaleLowerCase());
      return wantedTags.every((tag) => itemTags.includes(tag));
    });

    const direction = this._filters.direction === "asc" ? 1 : -1;
    return items.sort((left, right) => {
      const leftValue = this._sortValue(left);
      const rightValue = this._sortValue(right);
      if (leftValue === rightValue) return left.name.localeCompare(right.name);
      if (leftValue === null || leftValue === undefined) return -1 * direction;
      if (rightValue === null || rightValue === undefined) return 1 * direction;
      return (leftValue < rightValue ? -1 : 1) * direction;
    });
  }

  _sortValue(item) {
    switch (this._filters.sort) {
      case "store": return this._storeLabel(item).toLocaleLowerCase();
      case "category": return (item.category || "").toLocaleLowerCase();
      case "rating": return item.rating;
      case "status": return item.status || "";
      case "last_reviewed": return item.last_reviewed_at || "";
      case "discovered": return item.discovered_at;
      case "usages": return item.usages.length;
      case "installed": return item.installed ? 1 : 0;
      case "version": return (item.version || "").toLocaleLowerCase();
      default: return item.name.toLocaleLowerCase();
    }
  }

  _versionParts(version) {
    const match = String(version || "").match(/\d+(?:\.\d+)+/);
    return match ? match[0].split(".").map(Number) : null;
  }

  _isUpdateAvailable(item) {
    if (!item.installed || !item.version || !item.available_version) return false;
    const current = this._versionParts(item.version);
    const available = this._versionParts(item.available_version);
    if (!current || !available) return false;
    const length = Math.max(current.length, available.length);
    for (let index = 0; index < length; index += 1) {
      const currentPart = current[index] || 0;
      const availablePart = available[index] || 0;
      if (availablePart !== currentPart) return availablePart > currentPart;
    }
    return false;
  }

  _updateIndicator(item) {
    if (!this._isUpdateAvailable(item)) return "";
    return `<span class="update-indicator" role="img" aria-label="Update available" title="Update available"><ha-icon icon="mdi:arrow-up-circle"></ha-icon><span class="sr-only">Update available</span></span>`;
  }

  async _handleInput(event) {
    const target = event.target;
    const setting = target.dataset?.setting;
    if (setting === "include_core" && event.type === "change") {
      await this._saveSettings({ include_core: target.checked });
      return;
    }
    if (setting === "enable_repairs" && event.type === "change") {
      await this._saveSettings({ enable_repairs: target.checked });
      return;
    }
    if (setting === "review_interval_days" && event.type === "change") {
      await this._saveSettings({ review_interval_days: Number(target.value) });
      return;
    }
    const filter = target.dataset?.filter;
    if (!filter) return;
    this._filters[filter] = target.value;
    this._renderResults();
  }

  async _saveSettings(changes) {
    if (this._saving) return;
    const current = this._data?.settings || {};
    const settings = {
      include_core: current.include_core === true,
      enable_repairs: current.enable_repairs !== false,
      review_interval_days: Number(current.review_interval_days || 90),
      ...changes,
    };
    this._saving = true;
    this._error = "";
    this.render();
    try {
      await this._hass.callWS({
        type: "integration_tracker/settings/update",
        ...settings,
      });
      this._announce("Settings saved");
      await this.refresh();
    } catch (error) {
      this._error = error?.message || String(error);
      this.render();
    } finally {
      this._saving = false;
      this.render();
    }
  }

  async _handleClick(event) {
    const actionTarget = event.target.closest("[data-action]");
    if (!actionTarget) return;
    const action = actionTarget.dataset.action;
    if (action === "sort") {
      this._sortByColumn(actionTarget.dataset.sort);
    } else if (action === "open") {
      this._selectedId = actionTarget.dataset.itemId;
      this._editingUsageId = undefined;
      this.render();
      queueMicrotask(() => this.shadowRoot.querySelector(".dialog")?.focus());
    } else if (action === "close") {
      this._selectedId = undefined;
      this._editingUsageId = undefined;
      this.render();
    } else if (action === "open-settings") {
      this._settingsOpen = true;
      this.render();
      queueMicrotask(() => this.shadowRoot.querySelector(".settings-dialog")?.focus());
    } else if (action === "close-settings") {
      this._settingsOpen = false;
      this.render();
    } else if (action === "sync") {
      await this._sync(actionTarget);
    } else if (action === "detect-usages") {
      await this._detectUsages(actionTarget);
    } else if (action === "refresh-usages") {
      await this._refreshUsages(actionTarget);
    } else if (action === "review") {
      await this._review(actionTarget);
    } else if (action === "rating") {
      this._setRating(Number(actionTarget.dataset.rating));
    } else if (action === "clear-rating") {
      this._setRating(null);
    } else if (action === "remove-tag") {
      this._removeTag(actionTarget.dataset.tag);
    } else if (action === "edit-usage") {
      this._editingUsageId = actionTarget.dataset.usageId;
      this.render();
    } else if (action === "cancel-usage") {
      this._editingUsageId = undefined;
      this.render();
    } else if (action === "remove-usage") {
      await this._removeUsage(actionTarget);
    } else if (action === "usage-link") {
      this._openUrl(actionTarget.dataset.url);
    } else if (["confirm-usage", "ignore-usage", "convert-usage"].includes(action)) {
      await this._moderateUsage(actionTarget, action);
    }
  }

  _sortByColumn(sort) {
    if (!sort) return;
    if (this._filters.sort === sort) {
      this._filters.direction = this._filters.direction === "asc" ? "desc" : "asc";
    } else {
      this._filters.sort = sort;
      this._filters.direction = "asc";
    }
    this._renderResults();
  }

  _handleKeydown(event) {
    if (!event.target.matches("[data-tag-input]") || !["Enter", ","].includes(event.key)) return;
    event.preventDefault();
    this._addTags(event.target.value);
    event.target.value = "";
  }

  _addTags(rawValue) {
    const hidden = this.shadowRoot.querySelector("#tags-value");
    if (!hidden) return;
    const tags = hidden.value ? hidden.value.split(", ") : [];
    const seen = new Set(tags.map((tag) => tag.toLocaleLowerCase()));
    for (const rawTag of rawValue.split(",")) {
      const tag = rawTag.trim();
      if (tag && !seen.has(tag.toLocaleLowerCase())) {
        tags.push(tag);
        seen.add(tag.toLocaleLowerCase());
      }
    }
    hidden.value = tags.join(", ");
    this._renderTagChips(tags);
  }

  _removeTag(tagToRemove) {
    const hidden = this.shadowRoot.querySelector("#tags-value");
    if (!hidden) return;
    const tags = hidden.value
      .split(", ")
      .filter((tag) => tag.toLocaleLowerCase() !== tagToRemove.toLocaleLowerCase());
    hidden.value = tags.join(", ");
    this._renderTagChips(tags);
  }

  _renderTagChips(tags) {
    const list = this.shadowRoot.querySelector(".tag-list");
    if (!list) return;
    list.innerHTML = tags
      .map((tag) => `<span class="tag-chip"><span>${escapeHtml(tag)}</span><button type="button" class="tag-remove" data-action="remove-tag" data-tag="${escapeHtml(tag)}" aria-label="Remove tag ${escapeHtml(tag)}">×</button></span>`)
      .join("");
  }

  async _handleSubmit(event) {
    event.preventDefault();
    if (event.target.id === "details-form") await this._saveDetails(event.target);
    if (event.target.id === "usage-form") await this._saveUsage(event.target);
  }

  _setRating(value) {
    const input = this.shadowRoot.querySelector("#rating-value");
    if (!input) return;
    input.value = value ?? "";
    this.shadowRoot.querySelectorAll("[data-action='rating']").forEach((button) => {
      button.classList.toggle("selected", Number(button.dataset.rating) <= (value || 0));
      button.setAttribute("aria-pressed", Number(button.dataset.rating) === value ? "true" : "false");
    });
  }

  async _runMutation(button, request) {
    if (this._saving) return false;
    this._saving = true;
    this._error = "";
    if (button) button.disabled = true;
    try {
      await this._hass.callWS(request);
      await this.refresh();
      return true;
    } catch (error) {
      this._error = error?.message || String(error);
      this.render();
      return false;
    } finally {
      this._saving = false;
      if (button?.isConnected) button.disabled = false;
      this.render();
    }
  }

  async _sync(button) {
    const previousText = button.textContent;
    button.textContent = "Syncing…";
    const ok = await this._runMutation(button, { type: "integration_tracker/sync" });
    if (button.isConnected) button.textContent = previousText;
    if (ok) this._announce("Synchronization completed");
  }

  async _detectUsages(button) {
    const previousText = button.textContent;
    button.textContent = "Detecting…";
    const ok = await this._runMutation(button, { type: "integration_tracker/usage/detect" });
    if (button.isConnected) button.textContent = previousText;
    if (ok) this._announce("Usage detection completed");
  }

  async _refreshUsages(button) {
    const previousText = button.textContent;
    button.textContent = "Refreshing…";
    const ok = await this._runMutation(button, {
      type: "integration_tracker/usage/refresh",
      item_id: this._selectedId,
    });
    if (button.isConnected) button.textContent = previousText;
    if (ok) this._announce("Usages refreshed");
  }

  async _moderateUsage(button, action) {
    const command = {
      "confirm-usage": "integration_tracker/usage/confirm",
      "ignore-usage": "integration_tracker/usage/ignore",
      "convert-usage": "integration_tracker/usage/convert",
    }[action];
    const ok = await this._runMutation(button, {
      type: command,
      item_id: this._selectedId,
      usage_id: button.dataset.usageId,
    });
    if (ok) this._announce("Usage updated");
  }

  async _review(button) {
    const ok = await this._runMutation(button, {
      type: "integration_tracker/review",
      item_id: this._selectedId,
    });
    if (ok) this._announce("Review recorded");
  }

  async _saveDetails(form) {
    const submit = form.querySelector("button[type='submit']");
    const pendingTagInput = form.querySelector("[data-tag-input]");
    if (pendingTagInput?.value.trim()) {
      this._addTags(pendingTagInput.value);
      pendingTagInput.value = "";
    }
    const formData = new FormData(form);
    const rating = formData.get("rating");
    const tags = formData.get("tags").split(", ").filter(Boolean);
    const ok = await this._runMutation(submit, {
      type: "integration_tracker/update",
      item_id: this._selectedId,
      rating: rating ? Number(rating) : null,
      status: formData.get("status") || null,
      notes: formData.get("notes") || null,
      tags,
    });
    if (ok) this._announce("Details saved");
  }

  async _saveUsage(form) {
    const submit = form.querySelector("button[type='submit']");
    const formData = new FormData(form);
    const request = {
      type: this._editingUsageId
        ? "integration_tracker/usage/update"
        : "integration_tracker/usage/add",
      item_id: this._selectedId,
      name: formData.get("usage-name"),
      usage_type: formData.get("usage-type"),
      url: formData.get("usage-url") || null,
    };
    if (this._editingUsageId) request.usage_id = this._editingUsageId;
    const ok = await this._runMutation(submit, request);
    if (ok) {
      this._editingUsageId = undefined;
      this.render();
      this._announce("Usage saved");
    }
  }

  async _removeUsage(button) {
    const ok = await this._runMutation(button, {
      type: "integration_tracker/usage/remove",
      item_id: this._selectedId,
      usage_id: button.dataset.usageId,
    });
    if (ok) this._announce("Usage removed");
  }

  _openUrl(url) {
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  _announce(message) {
    const live = this.shadowRoot.querySelector("#live-region");
    if (live) live.textContent = message;
  }

  render() {
    if (!this.shadowRoot) return;
    this.shadowRoot.innerHTML = `
      <style>${this._styles()}</style>
      <main>
        ${this._renderHeader()}
        <div id="live-region" class="sr-only" aria-live="polite"></div>
        ${this._error ? `<div class="message error" role="alert">${escapeHtml(this._error)}</div>` : ""}
        ${this._loading ? this._renderLoading() : this._renderContent()}
      </main>
      ${this.selectedItem ? this._renderDialog(this.selectedItem) : ""}
      ${this._settingsOpen ? this._renderSettingsDialog() : ""}
    `;
  }

  _renderHeader() {
    const lastSync = this._data?.last_synced_at
      ? this._formatDate(this._data.last_synced_at)
      : "Never";
    return `
      <header class="page-hero">
        <div class="hero-title">
          <span class="hero-icon"><img src="/integration_tracker_static/brand/icon.png" alt="" /></span>
          <div>
          <h1>Integration Tracker</h1>
          <p>Inventory, context, lifecycle, and review for your community repositories.</p>
          </div>
        </div>
        <div class="sync-block">
          <span>Last synchronized: ${escapeHtml(lastSync)}</span>
          <div class="sync-actions">
            <button class="secondary" data-action="open-settings" ${this._saving ? "disabled" : ""}>Open settings</button>
            <button class="secondary" data-action="detect-usages" ${this._saving ? "disabled" : ""}>Detect usages</button>
            <button class="primary" data-action="sync" ${this._saving ? "disabled" : ""}>Sync now</button>
          </div>
        </div>
      </header>
      ${this._data?.sync_error ? `<div class="message warning">Community-store sync: ${escapeHtml(this._data.sync_error)}</div>` : ""}
    `;
  }

  _renderLoading() {
    return `<div class="loading" role="status"><span class="spinner"></span>Loading registry…</div>`;
  }

  _renderContent() {
    if (!this._data) {
      return `<div class="empty"><h2>Registry unavailable</h2><p>Reload the page to try again.</p></div>`;
    }
    return `${this._renderSummary()}${this._renderFilters()}<section id="results">${this._renderResultsHtml()}</section>`;
  }

  _renderSettingsDialog() {
    const includeCore = this._data.settings?.include_core === true;
    const enableRepairs = this._data.settings?.enable_repairs !== false;
    const reviewInterval = this._data.settings?.review_interval_days || 90;
    return `<div class="overlay" data-action="close-settings">
      <section class="dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-dialog-title" tabindex="-1" data-action="settings-dialog">
        <div class="dialog-head"><div><h2 id="settings-dialog-title">Settings</h2><small>Configure panel visibility and review alerts.</small></div><button class="icon-button" data-action="close-settings" aria-label="Close settings">×</button></div>
        <div class="dialog-body settings-body">
          <label class="setting-toggle"><input type="checkbox" data-setting="include_core" ${includeCore ? "checked" : ""} ${this._saving ? "disabled" : ""}><span><strong>Show configured Home Assistant Core integrations</strong><small>Includes only Core integrations with a configured entry. Default: off.</small></span></label>
          <label class="setting-toggle"><input type="checkbox" data-setting="enable_repairs" ${enableRepairs ? "checked" : ""} ${this._saving ? "disabled" : ""}><span><strong>Generate review repairs</strong><small>Creates Home Assistant repair notices for items that need review. Default: on.</small></span></label>
          <label class="setting-field"><span><strong>Review interval (days)</strong><small>Days until a reviewed item needs attention again.</small></span><input data-setting="review_interval_days" type="number" min="1" max="3650" value="${reviewInterval}" ${this._saving ? "disabled" : ""}></label>
        </div>
      </section>
    </div>`;
  }

  _renderSummary() {
    const summary = this._data.summary;
    const cards = [
      [summary.total, "Tracked", "primary"],
      [summary.statuses.active || 0, "Active", "success"],
      [summary.statuses.testing || 0, "Testing", "info"],
      [summary.needs_review, "Need review", "warning"],
      [summary.no_known_usage, "No known usage", "neutral"],
      [summary.never_reviewed, "Never reviewed", "warning"],
      [summary.uninstalled, "Uninstalled", "muted"],
    ];
    return `<section class="summary" aria-label="Registry summary">${cards
      .map(([value, label, tone]) => `<article class="tone-${tone}"><strong>${value}</strong><span>${label}</span></article>`)
      .join("")}</section>`;
  }

  _renderFilters() {
    const f = this._filters;
    return `
      <section class="filters" aria-label="Filters and sorting">
        <label class="search"><span>Search</span><input data-filter="query" type="search" value="${escapeHtml(f.query)}" placeholder="Name, repository, notes, tags, usages"></label>
        <label><span>Installation</span><select data-filter="installation">
          ${option("all", "All", f.installation)}${option("installed", "Installed", f.installation)}${option("uninstalled", "Uninstalled", f.installation)}
        </select></label>
        <label><span>Status</span><select data-filter="status">
          ${option("all", "All", f.status)}${Object.entries(STATUS_LABELS).map(([value, label]) => option(value, label, f.status)).join("")}${option("none", "No status", f.status)}
        </select></label>
        <label><span>Rating</span><select data-filter="rating">
          ${option("all", "All", f.rating)}${option("3", "★★★", f.rating)}${option("2", "★★", f.rating)}${option("1", "★", f.rating)}${option("none", "No rating", f.rating)}
        </select></label>
        <label><span>Review</span><select data-filter="review">
          ${option("all", "All", f.review)}${Object.entries(REVIEW_LABELS).map(([value, label]) => option(value, label, f.review)).join("")}
        </select></label>
        <label><span>Store</span><select data-filter="store">
          ${option("all", "All", f.store)}${(this._data.stores || this._data.sources).map((value) => option(value, value === "marketplace" ? "Marketplace" : value.toUpperCase(), f.store)).join("")}
        </select></label>
        <label><span>Category</span><select data-filter="category">
          ${option("all", "All", f.category)}${this._data.categories.map((value) => option(value, value, f.category)).join("")}
        </select></label>
        <label><span>Tags</span><input data-filter="tags" list="filter-tags" value="${escapeHtml(f.tags)}" placeholder="dashboard, important"><datalist id="filter-tags">${this._data.tags.map((tag) => `<option value="${escapeHtml(tag)}"></option>`).join("")}</datalist></label>
        <label><span>Usage source</span><select data-filter="usageSource">${option("all", "All", f.usageSource)}${option("manual", "Manual", f.usageSource)}${option("detected", "Detected", f.usageSource)}</select></label>
        <label><span>Usage state</span><select data-filter="usageState">${option("all", "All", f.usageState)}${option("candidate", "Candidate", f.usageState)}${option("confirmed", "Confirmed", f.usageState)}${option("ignored", "Ignored", f.usageState)}${option("stale", "Stale", f.usageState)}</select></label>
        <label><span>Confidence</span><select data-filter="usageConfidence">${option("all", "All", f.usageConfidence)}${option("high", "High", f.usageConfidence)}${option("medium", "Medium", f.usageConfidence)}${option("low", "Low", f.usageConfidence)}</select></label>
      </section>`;
  }

  _renderResults() {
    const container = this.shadowRoot.querySelector("#results");
    if (container) container.innerHTML = this._renderResultsHtml();
  }

  _renderResultsHtml() {
    const items = this.filteredItems;
    if (!items.length) {
      return `<div class="empty"><h2>No matching integrations</h2><p>Adjust the search or filters to see more items.</p></div>`;
    }
    return `
      <div class="result-count">${items.length} of ${this._data.items.length} integrations</div>
      <div class="table-wrap"><table>
        <thead><tr>${this._renderSortHeader("Integration", "name")}${this._renderSortHeader("Store", "store")}${this._renderSortHeader("Category", "category")}${this._renderSortHeader("Status", "status")}${this._renderSortHeader("Rating", "rating")}${this._renderSortHeader("Uses", "usages")}${this._renderSortHeader("Last review", "last_reviewed")}${this._renderSortHeader("Installed", "installed")}${this._renderSortHeader("Version", "version")}</tr></thead>
        <tbody>${items.map((item) => this._renderRow(item)).join("")}</tbody>
      </table></div>`;
  }

  _renderSortHeader(label, sort) {
    const active = this._filters.sort === sort;
    const direction = active && this._filters.direction === "desc" ? "desc" : "asc";
    const arrow = active ? (direction === "asc" ? "↑" : "↓") : "";
    return `<th aria-sort="${active ? (direction === "asc" ? "ascending" : "descending") : "none"}"><button class="table-sort" data-action="sort" data-sort="${sort}" aria-label="Sort by ${label}${active ? `, currently ${direction === "asc" ? "ascending" : "descending"}` : ""}">${label}<span aria-hidden="true">${arrow}</span></button></th>`;
  }

  _renderReviewCell(item) {
    const reviewLabel = REVIEW_LABELS[item.review_state] || "Unknown";
    if (!item.last_reviewed_at) return `<td>${escapeHtml(reviewLabel)}</td>`;
    return `<td><span>${escapeHtml(this._formatDate(item.last_reviewed_at))}</span><small class="review-state">${escapeHtml(reviewLabel)}</small></td>`;
  }

  _renderRow(item) {
    return `<tr class="${item.installed ? "" : "uninstalled"} status-${escapeHtml(this._statusClass(item))}" tabindex="0" data-action="open" data-item-id="${escapeHtml(item.id)}">
      <td><div class="integration-cell">${this._renderIcon(item)}<div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.repository)}</small></div></div></td>
      <td>${this._badge(this._storeLabel(item), `store-${this._storeKey(item)}`)}</td>
      <td><span class="category-label"><ha-icon icon="${this._categoryIcon(item)}"></ha-icon>${escapeHtml(item.category || "—")}</span></td>
      <td>${this._badge(item.status ? STATUS_LABELS[item.status] : "No status", this._statusClass(item))}</td>
      <td class="stars" aria-label="${item.rating ? `${item.rating} stars` : "No rating"}">${item.rating ? "★".repeat(item.rating) + "☆".repeat(3 - item.rating) : "—"}</td>
      <td>${item.usages.length}</td>
      ${this._renderReviewCell(item)}
      <td>${this._installationIcon(item.installed)}</td>
      <td><span class="version-value">${escapeHtml(item.version || "—")}${this._updateIndicator(item)}</span></td>
    </tr>`;
  }

  _renderIcon(item) {
    if (item.icon && /^(https?:\/\/|data:image\/)/i.test(item.icon)) {
      return `<span class="item-icon-wrap"><img class="item-icon" src="${escapeHtml(item.icon)}" alt="" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="item-icon fallback" hidden><ha-icon icon="${this._categoryIcon(item)}"></ha-icon></span></span>`;
    }
    return `<span class="item-icon fallback"><ha-icon icon="${this._categoryIcon(item)}"></ha-icon></span>`;
  }

  _badge(text, style = "") {
    return `<span class="badge ${style}">${escapeHtml(text)}</span>`;
  }

  _installationIcon(installed) {
    const label = installed ? "Installed" : "Not installed";
    const icon = installed ? "mdi:check-circle" : "mdi:close-circle";
    return `<span class="installation-icon ${installed ? "installed" : "uninstalled"}" role="img" aria-label="${label}" title="${label}"><ha-icon icon="${icon}"></ha-icon><span class="sr-only">${label}</span></span>`;
  }

  _renderDialog(item) {
    const editing = item.usages.find((usage) => usage.id === this._editingUsageId);
    const manualUsages = item.usages.filter((usage) => usage.source !== "detected");
    const automaticUsages = item.usages.filter((usage) => usage.source === "detected");
    return `<div class="overlay details-overlay" data-action="close">
      <section class="dialog details-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" tabindex="-1" data-action="dialog">
        <div class="dialog-head">
          <div class="integration-cell">${this._renderIcon(item)}<div><h2 id="dialog-title">${escapeHtml(item.name)}</h2><small>${escapeHtml(item.repository)}</small></div></div>
          <button class="icon-button" data-action="close" aria-label="Close details">×</button>
        </div>
        <div class="dialog-body">
          <section class="metadata">
            <h3>Provider metadata</h3>
            <dl>
              <div><dt>Installation store</dt><dd>${escapeHtml(this._storeLabel(item))}</dd></div>
              <div><dt>Stable identity</dt><dd>${escapeHtml(item.source)}:${escapeHtml(item.repository)}</dd></div>
              <div><dt>Category</dt><dd>${escapeHtml(item.category || "—")}</dd></div>
              <div><dt>Installed</dt><dd>${this._installationIcon(item.installed)}</dd></div>
              <div><dt>Installed version</dt><dd>${escapeHtml(item.version || "—")}</dd></div>
              <div><dt>Available version</dt><dd><span class="version-value">${escapeHtml(item.available_version || "—")}${this._updateIndicator(item)}</span></dd></div>
              <div><dt>Discovered</dt><dd>${escapeHtml(this._formatDate(item.discovered_at, true))}</dd></div>
              ${item.uninstalled_at ? `<div><dt>Uninstalled</dt><dd>${escapeHtml(this._formatDate(item.uninstalled_at, true))}</dd></div>` : ""}
            </dl>
            ${item.repository_url ? `<a class="button secondary" href="${escapeHtml(item.repository_url)}" target="_blank" rel="noopener noreferrer">Open repository</a>` : ""}
          </section>
          <form id="details-form" class="editor">
            <h3>Your tracking data</h3>
            <fieldset><legend>Rating</legend><input id="rating-value" name="rating" type="hidden" value="${item.rating ?? ""}"><div class="rating-control">
              ${[1, 2, 3].map((rating) => `<button type="button" class="star-button ${rating <= (item.rating || 0) ? "selected" : ""}" data-action="rating" data-rating="${rating}" aria-label="Set ${rating} stars" aria-pressed="${rating === item.rating}">★</button>`).join("")}
              <button type="button" class="text-button" data-action="clear-rating">Clear</button>
            </div></fieldset>
            <label><span>Status</span><select name="status">${option("", "No status", item.status || "")}${Object.entries(STATUS_LABELS).map(([value, label]) => option(value, label, item.status)).join("")}</select></label>
            <label><span>Tags <small>Press Enter or comma to add</small></span><div class="tag-editor"><div class="tag-list" aria-live="polite">${item.tags.map((tag) => `<span class="tag-chip"><span>${escapeHtml(tag)}</span><button type="button" class="tag-remove" data-action="remove-tag" data-tag="${escapeHtml(tag)}" aria-label="Remove tag ${escapeHtml(tag)}">×</button></span>`).join("")}</div><input data-tag-input list="known-tags" placeholder="Add a tag"><input id="tags-value" name="tags" type="hidden" value="${escapeHtml(item.tags.join(", "))}"><datalist id="known-tags">${this._data.tags.map((tag) => `<option value="${escapeHtml(tag)}"></option>`).join("")}</datalist></div></label>
            <label><span>Notes</span><textarea name="notes" rows="6" placeholder="Why is this installed? What should you remember?">${escapeHtml(item.notes || "")}</textarea></label>
            <button class="primary" type="submit" ${this._saving ? "disabled" : ""}>Save details</button>
          </form>
          <details class="usages">
            <summary class="section-heading usages-summary"><div><h3>Known usages</h3><p>${item.usages.length} registered · ${manualUsages.length} manual · ${automaticUsages.length} automatic</p></div><span class="summary-chevron" aria-hidden="true">⌄</span></summary>
            <div class="usages-content">
              <div class="usage-toolbar"><button class="secondary" data-action="refresh-usages" ${this._saving ? "disabled" : ""}>Refresh usages</button></div>
              <div class="usage-columns">
                ${this._renderUsageGroup("Manual usages", manualUsages, "Added and maintained by you.", "Manual", "muted")}
                ${this._renderUsageGroup("Automatic detections", automaticUsages, "Experimental matches found by Integration Tracker.", "Beta", "info")}
              </div>
              <div class="usage-form-panel">${this._renderUsageForm(editing)}</div>
            </div>
          </details>
          <section class="reviews">
            <div class="section-heading"><div><h3>Reviews</h3><p>Keep track of review status and history.</p></div><button class="primary" data-action="review" ${this._saving ? "disabled" : ""}>Mark as reviewed</button></div>
            <div class="review-overview">
              <div class="review-state-card"><span class="review-fact-label">Current state</span>${this._reviewBadge(item)}</div>
              <div class="review-fact"><span class="review-fact-label">Interval</span><strong>${this._data.review_interval_days} days</strong></div>
              <div class="review-fact"><span class="review-fact-label">Last reviewed</span><strong>${escapeHtml(this._formatDate(item.last_reviewed_at, true))}</strong></div>
              <div class="review-fact"><span class="review-fact-label">Next review</span>${this._renderNextReview(item)}</div>
            </div>
            <details class="review-history" ${item.review_history.length <= 3 ? "open" : ""}><summary class="review-history-summary"><div><h4>Review history</h4><small>${item.review_history.length} ${item.review_history.length === 1 ? "entry" : "entries"}</small></div><span class="summary-chevron" aria-hidden="true">⌄</span></summary>${item.review_history.length ? `<ol>${[...item.review_history].reverse().map((review) => `<li><span class="review-history-dot" aria-hidden="true"></span><time>${escapeHtml(this._formatDate(review.reviewed_at, true))}</time></li>`).join("")}</ol>` : `<div class="empty compact">This integration has never been reviewed.</div>`}</details>
          </section>
        </div>
      </section>
    </div>`;
  }

  _renderUsageGroup(title, usages, description, badgeLabel, badgeStyle) {
    return `<section class="usage-group">
      <div class="usage-group-heading"><div><h4>${title}</h4><p>${description}</p></div>${this._badge(badgeLabel, badgeStyle)}</div>
      ${usages.length ? `<ul>${usages.map((usage) => this._renderUsage(usage)).join("")}</ul>` : `<div class="empty compact">No ${title.toLocaleLowerCase()} registered.</div>`}
    </section>`;
  }

  _reviewBadge(item) {
    const state = item.review_state || "unknown";
    const style = state === "up_to_date" ? "success" : state === "needs_review" ? "warning" : "muted";
    const icon = state === "up_to_date" ? "mdi:check-circle" : state === "needs_review" ? "mdi:alert-circle" : "mdi:clock-outline";
    return `<span class="review-status ${style}"><ha-icon icon="${icon}"></ha-icon><span>${escapeHtml(REVIEW_LABELS[state] || "Unknown")}</span></span>`;
  }

  _nextReviewDate(item) {
    if (!item.last_reviewed_at) return null;
    const lastReviewed = new Date(item.last_reviewed_at);
    if (Number.isNaN(lastReviewed.getTime())) return null;
    return new Date(lastReviewed.getTime() + Number(this._data.review_interval_days || 90) * 86400000);
  }

  _renderNextReview(item) {
    const nextReview = this._nextReviewDate(item);
    if (!nextReview) return "<strong>Not scheduled</strong><small>After first review</small>";
    const overdue = nextReview.getTime() < Date.now();
    return `<strong class="${overdue ? "review-overdue" : ""}">${escapeHtml(this._formatDate(nextReview.toISOString(), true))}</strong><small>${overdue ? "Overdue" : "Scheduled"}</small>`;
  }

  _renderUsage(usage) {
    const state = usage.source === "detected"
      ? (usage.ignored ? "Ignored" : usage.stale ? "Stale" : usage.confirmed ? "Confirmed" : "Candidate")
      : "Manual";
    const evidence = usage.evidence || {};
    const evidenceText = evidence.reference
      ? `Evidence: ${evidence.reference}${evidence.path ? ` · ${evidence.path}` : ""}`
      : "No automatic evidence recorded";
    const detectorText = usage.detector ? ` · ${usage.detector}` : "";
    const confidenceText = usage.confidence ? ` · ${usage.confidence} confidence` : "";
    return `<li><div class="usage-main"><ha-icon icon="${USAGE_ICONS[usage.type] || USAGE_ICONS.other}"></ha-icon><div><strong>${escapeHtml(usage.name)}</strong><small>${escapeHtml(usage.type)}${usage.url ? ` · ${escapeHtml(usage.url)}` : ""}</small><small class="usage-meta"><span class="badge ${usage.source === "detected" ? "info" : "muted"}">${escapeHtml(state)}</span>${escapeHtml(`${detectorText}${confidenceText}`)}</small><small class="usage-evidence">${escapeHtml(evidenceText)}${usage.last_seen_at ? ` · Last seen ${escapeHtml(this._formatDate(usage.last_seen_at))}` : ""}</small></div></div><div class="row-actions">
      ${usage.url ? `<button class="text-button" data-action="usage-link" data-url="${escapeHtml(usage.url)}">Open</button>` : ""}
      ${usage.source === "detected" && !usage.confirmed && !usage.ignored ? `<button class="text-button" data-action="confirm-usage" data-usage-id="${escapeHtml(usage.id)}">Confirm</button><button class="text-button" data-action="ignore-usage" data-usage-id="${escapeHtml(usage.id)}">Ignore</button>` : ""}
      ${usage.source === "detected" ? `<button class="text-button" data-action="convert-usage" data-usage-id="${escapeHtml(usage.id)}">Keep manually</button>` : ""}
      <button class="text-button" data-action="edit-usage" data-usage-id="${escapeHtml(usage.id)}">Edit</button>
      <button class="text-button danger" data-action="remove-usage" data-usage-id="${escapeHtml(usage.id)}">Remove</button>
    </div></li>`;
  }

  _renderUsageForm(usage) {
    return `<form id="usage-form" class="usage-form">
      <h4>${usage ? "Edit usage" : "Add usage"}</h4>
      <label><span>Name</span><input name="usage-name" required value="${escapeHtml(usage?.name || "")}" placeholder="Health dashboard"></label>
      <label><span>Type</span><select name="usage-type">${USAGE_TYPES.map((type) => option(type, type, usage?.type || "dashboard")).join("")}</select></label>
      <label><span>URL <small>Optional</small></span><input name="usage-url" value="${escapeHtml(usage?.url || "")}" placeholder="/dashboard-health or https://…"></label>
      <div class="form-actions"><button class="primary" type="submit" ${this._saving ? "disabled" : ""}>${usage ? "Update usage" : "Add usage"}</button>${usage ? `<button type="button" class="secondary" data-action="cancel-usage">Cancel</button>` : ""}</div>
    </form>`;
  }

  _formatDate(value, absolute = false) {
    if (!value) return "Never";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    if (absolute) return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
    const days = Math.round((date.getTime() - Date.now()) / 86400000);
    if (Math.abs(days) < 1) return "Today";
    if (Math.abs(days) < 30) return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(days, "day");
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
  }

  _styles() {
    return `
      :host { display:block; min-height:100%; color:var(--primary-text-color); background:var(--primary-background-color); font-family:var(--paper-font-body1_-_font-family, sans-serif); }
      * { box-sizing:border-box; }
      main { max-width:1500px; margin:0 auto; padding:calc(24px + env(safe-area-inset-top)) calc(24px + env(safe-area-inset-right)) calc(32px + env(safe-area-inset-bottom)) calc(24px + env(safe-area-inset-left)); }
      header { display:flex; align-items:flex-start; justify-content:space-between; gap:24px; margin-bottom:24px; }
      h1,h2,h3,h4,p { margin-top:0; } h1 { margin-bottom:6px; font-size:2rem; } header p,.section-heading p { color:var(--secondary-text-color); margin-bottom:0; }
      button,.button,input,select,textarea { font:inherit; } button,.button { min-height:40px; border-radius:var(--ha-card-border-radius, 10px); padding:8px 14px; cursor:pointer; text-decoration:none; display:inline-flex; align-items:center; justify-content:center; border:1px solid var(--divider-color); color:var(--primary-text-color); background:var(--card-background-color); }
      button:focus-visible,.button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible,tr:focus-visible { outline:3px solid var(--primary-color); outline-offset:2px; }
      button:disabled { opacity:.55; cursor:wait; } button.primary { color:var(--text-primary-color); background:var(--primary-color); border-color:var(--primary-color); font-weight:600; } .secondary { background:var(--secondary-background-color); } .text-button { min-height:34px; padding:4px 8px; border-color:transparent; background:transparent; color:var(--primary-color); } .danger { color:var(--error-color); }
      .sync-block { display:flex; flex-direction:column; align-items:flex-end; gap:8px; color:var(--secondary-text-color); font-size:.9rem; } .sync-actions { display:flex; align-items:center; gap:8px; }
      .summary { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:12px; margin-bottom:20px; }
      .summary article,.filters,.table-wrap,.metadata,.editor,.usages,.reviews { background:var(--card-background-color); border:1px solid var(--divider-color); border-radius:var(--ha-card-border-radius, 12px); box-shadow:var(--ha-card-box-shadow, none); }
      .setting-toggle,.setting-field { display:flex; flex-direction:row; align-items:flex-start; gap:12px; margin-top:16px; cursor:pointer; } .setting-toggle input { width:20px; height:20px; margin:2px 0 0; accent-color:var(--primary-color); } .setting-toggle strong,.setting-toggle small,.setting-field strong,.setting-field small { display:block; } .setting-toggle small,.setting-field small { color:var(--secondary-text-color); margin-top:4px; } .setting-field { align-items:center; cursor:default; } .setting-field > span { flex:1; } .setting-field input { max-width:120px; } .settings-body { gap:4px; }
      .summary article { position:relative; overflow:hidden; padding:16px; display:flex; flex-direction:column; gap:4px; } .summary article::before { content:""; position:absolute; inset:0 auto 0 0; width:4px; background:var(--primary-color); } .summary strong { font-size:1.65rem; color:var(--primary-color); } .summary span { color:var(--secondary-text-color); } .summary .tone-success::before { background:var(--success-color); } .summary .tone-success strong { color:var(--success-color); } .summary .tone-info::before { background:var(--info-color, var(--primary-color)); } .summary .tone-info strong { color:var(--info-color, var(--primary-color)); } .summary .tone-warning::before { background:var(--warning-color); } .summary .tone-warning strong { color:var(--warning-color); } .summary .tone-muted::before { background:var(--disabled-text-color); } .summary .tone-neutral::before { background:var(--secondary-text-color); }
      .filters { display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:12px; padding:16px; margin-bottom:18px; } .filters .search { grid-column:span 2; }
      label { display:flex; flex-direction:column; gap:6px; font-size:.9rem; } label>span,legend { font-weight:600; } label small { color:var(--secondary-text-color); font-weight:400; }
      input,select,textarea { width:100%; color:var(--primary-text-color); background:var(--input-fill-color, var(--secondary-background-color)); border:1px solid var(--input-idle-line-color, var(--divider-color)); border-radius:8px; padding:10px 12px; } textarea { resize:vertical; }
      .result-count { color:var(--secondary-text-color); margin:0 0 8px 4px; } .table-wrap { overflow:auto; } table { width:100%; border-collapse:collapse; min-width:980px; } th,td { padding:13px 12px; text-align:left; border-bottom:1px solid var(--divider-color); } th { color:var(--secondary-text-color); font-size:.8rem; text-transform:uppercase; letter-spacing:.04em; } .table-sort { min-height:0; padding:0; border:0; border-radius:4px; color:inherit; background:transparent; font-size:inherit; text-transform:inherit; letter-spacing:inherit; font-weight:600; } .table-sort:hover { color:var(--primary-color); } .table-sort span { display:inline-block; min-width:1em; margin-left:4px; color:var(--primary-color); } tbody tr { cursor:pointer; } tbody tr:hover { background:var(--secondary-background-color); } tbody tr:last-child td { border-bottom:0; } tr.uninstalled { opacity:.72; }
      .hero-title { display:flex; align-items:center; gap:14px; } .hero-icon { display:grid; place-items:center; width:52px; height:52px; padding:7px; background:var(--primary-color); border-radius:16px; box-shadow:var(--ha-card-box-shadow, none); } .hero-icon img { width:100%; height:100%; object-fit:contain; border-radius:10px; }
      .integration-cell { display:flex; align-items:center; gap:12px; min-width:200px; } .integration-cell strong,.integration-cell small { display:block; } .integration-cell small,td small { color:var(--secondary-text-color); margin-top:3px; } td .review-state { font-size:.78rem; } .installation-icon { display:inline-flex; align-items:center; justify-content:center; } .installation-icon ha-icon { --mdc-icon-size:24px; } .installation-icon.installed { color:var(--success-color); } .installation-icon.uninstalled { color:var(--error-color); } .version-value { display:inline-flex; align-items:center; gap:5px; } .update-indicator { display:inline-flex; color:var(--warning-color); } .update-indicator ha-icon { --mdc-icon-size:19px; }
      .item-icon-wrap { display:grid; place-items:center; width:40px; height:40px; flex:0 0 40px; } .item-icon { width:40px; height:40px; object-fit:contain; border-radius:8px; } .item-icon.fallback { display:grid; place-items:center; color:var(--primary-color); background:var(--secondary-background-color); border:1px solid var(--divider-color); }
      [hidden] { display:none !important; }
      .category-label { display:inline-flex; align-items:center; gap:6px; color:var(--secondary-text-color); } .category-label ha-icon { --mdc-icon-size:18px; color:var(--primary-color); }
      .badge { display:inline-flex; border:1px solid var(--divider-color); background:var(--secondary-background-color); border-radius:999px; padding:3px 9px; white-space:nowrap; } .badge.success,.badge.store-marketplace { color:var(--success-color); border-color:color-mix(in srgb, var(--success-color) 45%, var(--divider-color)); } .badge.testing,.badge.info { color:var(--info-color, var(--primary-color)); } .badge.warning,.badge.active { color:var(--warning-color); } .badge.replace,.badge.archived { color:var(--error-color); } .badge.installed { color:var(--success-color); } .badge.muted,.badge.unused { color:var(--secondary-text-color); } .badge.store-hacs { color:var(--primary-color); } .stars,.star-button.selected { color:var(--warning-color); }
      .message { border:1px solid var(--divider-color); border-left:4px solid var(--primary-color); background:var(--card-background-color); border-radius:8px; padding:12px 14px; margin-bottom:16px; } .message.error { border-left-color:var(--error-color); } .message.warning { border-left-color:var(--warning-color); }
      .loading,.empty { text-align:center; padding:56px 24px; color:var(--secondary-text-color); } .loading { display:flex; justify-content:center; gap:10px; } .spinner { width:20px; height:20px; border:2px solid var(--divider-color); border-top-color:var(--primary-color); border-radius:50%; animation:spin .8s linear infinite; } @keyframes spin { to { transform:rotate(360deg); } }
      .overlay { position:fixed; z-index:10; inset:0; background:var(--mdc-dialog-scrim-color, rgba(0,0,0,.45)); display:flex; justify-content:flex-end; } .dialog { width:min(720px,100%); height:100%; overflow:auto; background:var(--primary-background-color); box-shadow:var(--ha-card-box-shadow); } .details-overlay { align-items:center; justify-content:center; padding:16px; } .details-dialog { width:min(1180px,100%); height:min(92vh,100%); border-radius:var(--ha-card-border-radius, 16px); }
      .dialog-head { position:sticky; top:0; z-index:1; display:flex; align-items:center; justify-content:space-between; gap:16px; padding:18px 22px; border-bottom:1px solid var(--divider-color); background:var(--app-header-background-color, var(--card-background-color)); color:var(--app-header-text-color, var(--primary-text-color)); } .dialog-head h2 { margin-bottom:3px; } .icon-button { font-size:1.7rem; min-width:42px; padding:0; border-color:transparent; background:transparent; }
      .dialog-body { display:grid; gap:16px; padding:18px 22px calc(28px + env(safe-area-inset-bottom)); } .details-dialog .dialog-body { grid-template-columns:repeat(2,minmax(0,1fr)); } .details-dialog .usages,.details-dialog .reviews { grid-column:1/-1; } .details-dialog .usages { padding:0; overflow:hidden; } .metadata,.editor,.usages,.reviews { padding:18px; } dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; } dl div { min-width:0; } dt { color:var(--secondary-text-color); font-size:.8rem; } dd { margin:3px 0 0; overflow-wrap:anywhere; }
      .editor { display:grid; gap:14px; } fieldset { border:0; padding:0; margin:0; } .rating-control { display:flex; align-items:center; gap:2px; margin-top:5px; } .star-button { border:0; background:transparent; font-size:1.8rem; padding:2px; color:var(--disabled-text-color); } .tag-editor { display:grid; gap:8px; padding:8px; border:1px solid var(--input-idle-line-color, var(--divider-color)); border-radius:8px; background:var(--input-fill-color, var(--secondary-background-color)); } .tag-editor input { border:0; padding:6px 4px; background:transparent; } .tag-editor input:focus { outline:0; } .tag-list { display:flex; flex-wrap:wrap; gap:6px; min-height:28px; } .tag-chip { display:inline-flex; align-items:center; gap:4px; max-width:100%; padding:4px 5px 4px 9px; border:1px solid var(--divider-color); border-radius:999px; color:var(--primary-text-color); background:var(--card-background-color); } .tag-chip > span { overflow-wrap:anywhere; } .tag-remove { min-height:22px; width:22px; padding:0; border:0; border-radius:50%; color:var(--secondary-text-color); background:transparent; opacity:1; } .tag-remove:hover { color:var(--error-color); background:var(--secondary-background-color); }
      .section-heading { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; } .section-heading h3 { margin-bottom:3px; } .usages-summary { padding:18px; cursor:pointer; list-style:none; } .usages-summary::-webkit-details-marker { display:none; } .summary-chevron { color:var(--secondary-text-color); font-size:1.5rem; line-height:1; transition:transform .2s ease; } details[open] .summary-chevron { transform:rotate(180deg); } .usages-content { padding:0 18px 18px; } .usage-toolbar { display:flex; justify-content:flex-end; margin-bottom:16px; } .usage-columns { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; } .usage-group { min-width:0; padding:16px; border:1px solid var(--divider-color); border-radius:var(--ha-card-border-radius, 10px); background:var(--secondary-background-color); } .usage-group-heading { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; } .usage-group-heading h4 { margin-bottom:3px; } .usage-group-heading p { color:var(--secondary-text-color); margin-bottom:0; font-size:.9rem; } .usage-group ul { list-style:none; margin:12px 0 0; padding:0; } .usage-group li { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:11px 0; border-bottom:1px solid var(--divider-color); } .usage-group li:last-child { border-bottom:0; } .usage-main { display:flex; align-items:flex-start; gap:10px; min-width:0; } .usage-main strong,.usage-main small { display:block; overflow-wrap:anywhere; } .usage-main small { color:var(--secondary-text-color); margin-top:3px; } .usage-main .usage-meta { display:flex; align-items:center; gap:6px; flex-wrap:wrap; } .usage-main .usage-meta .badge { font-size:.75rem; padding:2px 7px; } .usage-evidence { font-size:.78rem; opacity:.8; } .row-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; } .usage-form-panel { margin-top:16px; padding-top:16px; border-top:1px solid var(--divider-color); }
      .review-overview { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin-top:18px; } .review-state-card,.review-fact { display:flex; flex-direction:column; justify-content:center; gap:7px; min-height:76px; padding:13px 15px; border:1px solid var(--divider-color); border-radius:var(--ha-card-border-radius, 10px); background:var(--secondary-background-color); } .review-fact-label { color:var(--secondary-text-color); font-size:.78rem; } .review-fact strong { font-weight:600; overflow-wrap:anywhere; } .review-fact small { color:var(--secondary-text-color); } .review-overdue { color:var(--warning-color); } .review-status { display:inline-flex; align-items:center; align-self:flex-start; gap:6px; padding:5px 9px; border:1px solid var(--divider-color); border-radius:999px; font-weight:600; } .review-status ha-icon { --mdc-icon-size:18px; } .review-status.success { color:var(--success-color); } .review-status.warning { color:var(--warning-color); } .review-status.muted { color:var(--secondary-text-color); } .review-history { margin-top:18px; } .review-history-summary { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:10px 0; cursor:pointer; list-style:none; } .review-history-summary::-webkit-details-marker { display:none; } .review-history-summary h4 { margin-bottom:2px; } .review-history-summary small { color:var(--secondary-text-color); } .review-history ol { display:grid; gap:0; margin:0; padding:0; list-style:none; } .review-history li { position:relative; display:flex; align-items:center; gap:10px; min-height:34px; padding:5px 0 5px 20px; border-left:2px solid var(--divider-color); } .review-history li:last-child { border-left-color:transparent; } .review-history-dot { position:absolute; left:-6px; width:10px; height:10px; border:2px solid var(--card-background-color); border-radius:50%; background:var(--primary-color); } .usage-form { display:grid; grid-template-columns:2fr 1fr; gap:12px; padding-top:8px; } .usage-form h4,.usage-form label:last-of-type,.form-actions { grid-column:1/-1; } .form-actions { display:flex; gap:8px; } .empty.compact { padding:18px; background:var(--secondary-background-color); border-radius:8px; } .reviews ol { margin-bottom:0; }
      .sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; }
      @media (max-width:800px) { main { padding:16px; } header { flex-direction:column; } .sync-block { align-items:flex-start; } .filters .search { grid-column:1/-1; } th:nth-child(3),td:nth-child(3),th:nth-child(6),td:nth-child(6),th:nth-child(9),td:nth-child(9) { display:none; } table { min-width:690px; } .dialog-head,.dialog-body { padding-left:14px; padding-right:14px; } .details-overlay { padding:0; } .details-dialog { width:100%; height:100%; border-radius:0; } .details-dialog .dialog-body { grid-template-columns:1fr; } .details-dialog .metadata,.details-dialog .editor,.details-dialog .usages,.details-dialog .reviews { grid-column:auto; } .usages-content { padding-left:14px; padding-right:14px; } .usage-columns,.review-overview { grid-template-columns:1fr; } dl { grid-template-columns:1fr; } .usage-group li { align-items:flex-start; flex-direction:column; } .row-actions { justify-content:flex-start; } .tag-remove { opacity:1; } }
      @media (max-width:520px) { .filters { grid-template-columns:1fr; } .filters .search { grid-column:auto; } .usage-form { grid-template-columns:1fr; } .usage-form h4,.usage-form label:last-of-type,.form-actions { grid-column:auto; } }
    `;
  }
}

if (!customElements.get("integration-tracker-panel")) {
  customElements.define("integration-tracker-panel", IntegrationTrackerPanel);
}
