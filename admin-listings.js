/* 3 Pedals Auto KE — Vehicle Listings Moderation, Bulk Actions, Inline Edit Drawer & Pagination */
(() => {
  "use strict";

  const A = window.ThreePedalsAdmin;
  if (!A) return;
  const {
    $,
    esc,
    safeUrl,
    fmt,
    debounce,
    statusClass,
    state,
    showNotice,
    hideNotice,
    toast,
    confirm,
    prompt,
    openDrawer,
    closeDrawer,
    downloadCsv,
    recordAdminAudit,
    sb,
  } = A;

  const PAGE_SIZE = 25;
  let currentFilter = "pending";
  let currentPage = 1;
  const selectedIds = new Set();

  const GARAGE_CHECK_TAG = "[3P-GARAGE-CHECKED]";

  function isGarageChecked(x) {
    if (!x) return false;
    const boolFlags = [
      x.garage_inspected,
      x.pre_purchase_inspected,
      x.inspection_verified,
      x.garage_checked,
      x.is_inspected,
    ];
    if (
      boolFlags.some(
        (v) => v === true || v === 1 || /^(true|yes|1|verified|passed|checked)$/i.test(String(v || "").trim())
      )
    ) {
      return true;
    }
    const statusVal = String(x.inspection_status || x.garage_inspection_status || "")
      .trim()
      .toLowerCase();
    if (["verified", "passed", "checked", "inspected", "approved"].includes(statusVal)) return true;
    return /\[\s*3p[- ]garage[- ]checked\s*\]|verified\s+3\s*pedals\s+garage\s+pre[- ]purchase\s+inspection/i.test(
      String(x.description || "")
    );
  }

  function stripGarageCheckMarker(raw) {
    return String(raw || "")
      .replace(/\s*\[\s*3p[- ]garage[- ]checked\s*\]\s*/gi, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function applyGarageCheckMarker(raw, checked) {
    const clean = stripGarageCheckMarker(raw);
    if (!checked) return clean;
    return clean ? `${clean}\n\n${GARAGE_CHECK_TAG}` : GARAGE_CHECK_TAG;
  }

  function photosOf(x) {
    return Array.isArray(x?.photos) ? x.photos.map(safeUrl).filter(Boolean) : [];
  }

  function getFilteredListings() {
    const q = String($("listingSearch")?.value || "").trim().toLowerCase();
    const makeFilter = String($("listingMakeFilter")?.value || "all").trim().toLowerCase();
    const sellerType = $("listingSellerFilter")?.value || "all";
    const sort = $("listingSort")?.value || "newest";

    const statusList =
      currentFilter === "all"
        ? state.listings
        : state.listings.filter(
            (x) => String(x.status || "").toLowerCase() === currentFilter
          );

    const list = statusList.filter((x) => {
      const makeMatch =
        makeFilter === "all" ||
        String(x.make || "").trim().toLowerCase() === makeFilter;
      const typeMatch =
        sellerType === "all" ||
        String(x.seller_type || "private").toLowerCase() === sellerType;
      const queryMatch =
        !q ||
        [
          x.make,
          x.model,
          x.year,
          x.seller_name,
          x.seller_phone,
          x.seller_email,
          x.yard_name,
          x.yard_location,
          x.seller_type,
          x.status,
        ].some((v) => String(v ?? "").toLowerCase().includes(q));
      return makeMatch && typeMatch && queryMatch;
    });

    list.sort((a, b) =>
      sort === "oldest"
        ? new Date(a.created_at || 0) - new Date(b.created_at || 0)
        : sort === "price-high"
        ? Number(b.price || 0) - Number(a.price || 0)
        : sort === "price-low"
        ? Number(a.price || 0) - Number(b.price || 0)
        : sort === "year-new"
        ? Number(b.year || 0) - Number(a.year || 0)
        : sort === "year-old"
        ? Number(a.year || 0) - Number(b.year || 0)
        : new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    return { list, statusList, q };
  }

  function updateBulkBar(pageItems) {
    const bar = $("listingsBulkBar");
    const countEl = $("bulkSelectedCount");
    if (!bar || !countEl) return;
    if (!selectedIds.size) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    countEl.textContent = `${selectedIds.size} selected`;
    const selectBtn = $("bulkSelectVisible");
    if (selectBtn) {
      const allPageSelected =
        pageItems.length > 0 && pageItems.every((item) => selectedIds.has(String(item.id)));
      selectBtn.textContent = allPageSelected ? "Deselect page" : "Select page";
    }
  }

  function syncMakeFilterOptions() {
    const select = $("listingMakeFilter");
    if (!select) return;
    const previous = select.value || "all";
    const makes = [...new Set(
      state.listings
        .map((x) => String(x.make || "").trim())
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b));
    select.innerHTML =
      '<option value="all">All makes</option>' +
      makes.map((m) => `<option value="${esc(m.toLowerCase())}">${esc(m)}</option>`).join("");
    if (previous !== "all" && makes.some((m) => m.toLowerCase() === previous.toLowerCase())) {
      select.value = previous.toLowerCase();
    } else {
      select.value = "all";
    }
  }

  function renderListings() {
    syncMakeFilterOptions();
    const { list, statusList, q } = getFilteredListings();
    const summaryCounts = window.ThreePedalsLogic?.computeListingSummaryCounts
      ? window.ThreePedalsLogic.computeListingSummaryCounts(state.listings)
      : {
          active: state.listings.filter((x) => String(x.status || "").trim().toLowerCase() === "approved").length,
          pending: state.listings.filter((x) => String(x.status || "").trim().toLowerCase() === "pending").length,
          total: state.listings.length,
        };
    const pendingTotal = summaryCounts.pending;
    if ($("pendingCount")) $("pendingCount").textContent = String(pendingTotal);
    if ($("approvedCount")) $("approvedCount").textContent = String(summaryCounts.active);
    if ($("rejectedCount"))
      $("rejectedCount").textContent = String(
        state.listings.filter((x) => String(x.status || "").trim().toLowerCase() === "rejected").length
      );
    if ($("totalCount")) $("totalCount").textContent = String(summaryCounts.total);
    if ($("pendingQuickCount"))
      $("pendingQuickCount").textContent = pendingTotal ? String(pendingTotal) : "";
    if ($("summaryActiveListingsCount"))
      $("summaryActiveListingsCount").textContent = String(summaryCounts.active);
    if ($("summaryPendingListingsCount"))
      $("summaryPendingListingsCount").textContent = String(summaryCounts.pending);

    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pageItems = list.slice(startIdx, startIdx + PAGE_SIZE);

    if ($("listingResultCount")) {
      $("listingResultCount").textContent = `Showing ${pageItems.length} of ${list.length} (${statusList.length} ${currentFilter})`;
    }

    const container = $("listings");
    if (!container) return;
    if (!list.length) {
      container.innerHTML = `<div class="empty">${
        q
          ? "No vehicle listings match your search."
          : `No ${currentFilter === "all" ? "vehicle listings" : currentFilter + " listings"} found.`
      }</div>`;
      $("listingsPagination")?.classList.add("hidden");
      updateBulkBar([]);
      return;
    }

    const iconDetails = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const iconEdit = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>';
    const iconApprove = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
    const iconReject = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const iconDelete = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';

    container.innerHTML = pageItems
      .map((x) => {
        const photos = photosOf(x);
        const idStr = String(x.id);
        const checked = selectedIds.has(idStr) ? "checked" : "";
        const name = x.seller_name || x.yard_name || "Private seller";
        const phone = x.seller_phone || x.phone || x.whatsapp || "—";
        const title = [x.year, x.make, x.model].filter(Boolean).join(" ") || "Vehicle listing";
        const statusRaw = String(x.status || "pending").toLowerCase();
        const statusText = statusRaw === "approved" ? "LIVE" : statusRaw;
        const thumb = photos[0]
          ? `<img src="${esc(photos[0])}" alt="${esc(title)}" class="listing-thumb" loading="lazy" decoding="async">`
          : `<div class="listing-thumb listing-thumb-empty">3 PEDALS</div>`;
        return `
        <article class="listing corner-frame" data-id="${esc(idStr)}">
          <div class="summary">
            <div class="listing-thumb-wrap">
              <label class="listing-check-wrap" aria-label="Select ${esc(title)}">
                <input type="checkbox" class="listing-check" data-select-listing="${esc(idStr)}" ${checked} aria-label="Select ${esc(title)}">
              </label>
              ${thumb}
              <span class="listing-photo-count">${photos.length} photo${photos.length === 1 ? "" : "s"}</span>
            </div>
            <div class="listing-summary-lead">
              <div class="vehicle">
                <h2>${esc(title)}</h2>
                <div class="meta-line">
                  <span>${fmt(x.km)} km</span><span class="sep">·</span>
                  <span>${esc(x.fuel || "Fuel not specified")}</span><span class="sep">·</span>
                  <span>${esc(name)}</span>
                </div>
                <div class="listing-price-row">
                  <strong class="listing-price">KES ${fmt(x.price)}</strong>
                  <div class="listing-badges">
                    <span class="status ${esc(statusClass(statusRaw))}">${esc(statusText)}</span>${
                      isGarageChecked(x)
                        ? `<span class="status approved" title="Verified 3 Pedals Garage Pre-Purchase Inspection">✓ 3P Checked</span>`
                        : ""
                    }
                  </div>
                </div>
              </div>
            </div>
            <div class="actions">
              <button class="ghost listing-action-btn" type="button" data-view="${esc(idStr)}">${iconDetails}<span>Details</span></button>
              <button class="ghost listing-action-btn" type="button" data-edit-listing="${esc(idStr)}">${iconEdit}<span>Edit</span></button>
              ${
                statusRaw !== "approved"
                  ? `<button class="approve listing-action-btn" type="button" data-action="approve" data-id="${esc(idStr)}">${iconApprove}<span>Approve</span></button>`
                  : ""
              }
              ${
                statusRaw !== "rejected"
                  ? `<button class="reject listing-action-btn" type="button" data-action="reject" data-id="${esc(idStr)}">${iconReject}<span>Reject</span></button>`
                  : ""
              }
              <button class="danger listing-action-btn" type="button" data-action="delete" data-id="${esc(idStr)}">${iconDelete}<span>Delete</span></button>
            </div>
          </div>
          <div class="details">
            <div class="grid">
              <div>
                <div class="fields">
                  <div class="field"><strong>Seller</strong>${esc(name)}</div>
                  <div class="field"><strong>WhatsApp / phone</strong>${esc(phone)}</div>
                  <div class="field"><strong>Email</strong>${esc(x.seller_email || "—")}</div>
                  <div class="field"><strong>Location</strong>${esc(x.yard_location || "—")}</div>
                  <div class="field"><strong>Year</strong>${esc(x.year || "—")}</div>
                  <div class="field"><strong>Make &amp; Model</strong>${esc(
                    [x.make, x.model].filter(Boolean).join(" ") || "—"
                  )}</div>
                  <div class="field"><strong>Price</strong>KES ${fmt(x.price)}</div>
                  <div class="field"><strong>Submitted</strong>${esc(
                    A.fmtDate(x.created_at)
                  )}</div>
                </div>
                <div class="field" style="margin-top:10px"><strong>Description</strong><div class="desc">${esc(
                  stripGarageCheckMarker(x.description) || "No description provided."
                )}</div></div>
              </div>
              <div>
                <strong style="font-size:12px">Vehicle photos (${photos.length})</strong>
                <span class="photo-review-hint">Click any photo to open full-screen viewer.</span>
                <div class="photos" style="margin-top:8px">
                  ${
                    photos.length
                      ? photos
                          .map(
                            (p, i) =>
                              `<a href="${esc(p)}" class="admin-photo-open" data-photo-index="${i}" aria-label="View photo ${
                                i + 1
                              }"><img src="${esc(p)}" alt="Vehicle photo ${
                                i + 1
                              }" loading="lazy" decoding="async"></a>`
                          )
                          .join("")
                      : '<span class="meta">No photos uploaded.</span>'
                  }
                </div>
              </div>
            </div>
          </div>
        </article>`;
      })
      .join("");

    const pag = $("listingsPagination");
    if (pag) {
      if (totalPages > 1) {
        pag.classList.remove("hidden");
        pag.innerHTML = `
          <span class="meta">Page ${currentPage} of ${totalPages} · ${list.length} total</span>
          <div class="actions">
            <button type="button" class="ghost" data-list-page="${currentPage - 1}" ${
          currentPage <= 1 ? "disabled" : ""
        }>Previous</button>
            <button type="button" class="ghost" data-list-page="${currentPage + 1}" ${
          currentPage >= totalPages ? "disabled" : ""
        }>Next</button>
          </div>`;
      } else {
        pag.classList.add("hidden");
      }
    }

    updateBulkBar(pageItems);
  }

  async function loadListings(opts = {}) {
    if (!sb) {
      showNotice("Supabase is not configured.", "err");
      return;
    }
    if (!opts.silent) {
      hideNotice();
      if ($("listings")) $("listings").innerHTML = '<div class="empty">Loading listings…</div>';
    }
    const { data, error } = await sb
      .from("listings")
      .select(
        "id,make,model,year,price,km,fuel,status,seller_name,seller_phone,seller_email,yard_location,description,photos,whatsapp,seller_type,yard_name,created_at"
      )
      .order("created_at", { ascending: false });
    if (error) {
      showNotice("Could not load listings: " + error.message, "err");
      return;
    }
    state.listings = data || [];
    const validSet = new Set(state.listings.map((x) => String(x.id)));
    for (const id of [...selectedIds]) {
      if (!validSet.has(id)) selectedIds.delete(id);
    }
    renderListings();
  }

  function setFilter(nextFilter) {
    currentFilter = nextFilter || "pending";
    currentPage = 1;
    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.filter === currentFilter);
    });
    renderListings();
  }

  async function moderateListing(id, action) {
    const item = state.listings.find((x) => String(x.id) === String(id));
    const title = item
      ? [item.year, item.make, item.model].filter(Boolean).join(" ")
      : "this vehicle";

    let reason = "";
    if (action === "delete") {
      const ok = await confirm({
        eyebrow: "LISTINGS · DELETE",
        title: `Delete ${title}?`,
        message: "This permanently removes the listing from the database and cannot be undone.",
        confirmText: "Delete permanently",
        danger: true,
      });
      if (!ok) return false;
    } else if (action === "reject") {
      const res = await prompt({
        eyebrow: "LISTINGS · REJECT",
        title: `Reject ${title}?`,
        message:
          "The listing will be hidden from public inventory. Optionally record a reason in the audit trail.",
        label: "Rejection note (optional, saved to Audit History)",
        placeholder: "e.g. Blurry photos, incomplete price, duplicate entry…",
        multiline: true,
        required: false,
        confirmText: "Reject listing",
        danger: true,
      });
      if (res === null) return false;
      reason = res;
    } else if (action === "approve") {
      const ok = await confirm({
        eyebrow: "LISTINGS · APPROVE",
        title: `Approve ${title}?`,
        message: "This will publish the vehicle to the public marketplace immediately.",
        confirmText: "Approve & publish",
      });
      if (!ok) return false;
    }

    const q =
      action === "delete"
        ? sb.from("listings").delete().eq("id", id)
        : sb
            .from("listings")
            .update({ status: action === "approve" ? "approved" : "rejected" })
            .eq("id", id);

    const { error } = await q;
    if (error) {
      showNotice("Action failed: " + error.message, "err");
      return false;
    }

    await recordAdminAudit(
      action,
      "vehicle_listing",
      id,
      `${action} vehicle listing (${title})${reason ? " — Reason: " + reason : ""}`
    );

    toast(
      action === "delete" ? "Listing deleted." : `Listing ${action}d successfully.`,
      "ok"
    );
    await loadListings({ silent: true });
    window.ThreePedalsAdminOverview?.loadOverview?.({ silent: true });
    window.ThreePedalsAdminRequests?.loadRequestsInbox?.({ silent: true });
    return true;
  }

  function openListingDrawer(id, opts = {}) {
    const x = state.listings.find((row) => String(row.id) === String(id));
    if (!x) return;
    const photos = photosOf(x);
    const title = [x.year, x.make, x.model].filter(Boolean).join(" ") || "Vehicle listing";
    const seller = x.seller_name || x.yard_name || "Private seller";

    const bodyHtml = `
      <div class="meta-line" style="margin-bottom:12px">
        <span class="status ${esc(statusClass(x.status || "pending"))}">${esc(
      x.status || "pending"
    )}</span>
        <span class="sep">·</span><span>${esc(seller)}</span>
        <span class="sep">·</span><span>${esc(x.seller_phone || x.whatsapp || "No phone")}</span>
      </div>
      ${
        photos.length
          ? `<div class="photos" style="margin-bottom:16px">${photos
              .map(
                (p, i) =>
                  `<a href="${esc(p)}" class="admin-photo-open" data-photo-index="${i}"><img src="${esc(
                    p
                  )}" alt="Vehicle photo ${i + 1}" loading="lazy" decoding="async"></a>`
              )
              .join("")}</div>`
          : '<p class="meta">No photos uploaded.</p>'
      }
      <form id="drawerEditListingForm">
        <div class="editor-grid">
          <div><label for="dlYear">Year</label><input id="dlYear" type="number" min="1950" max="2030" value="${esc(
            x.year || ""
          )}" required></div>
          <div><label for="dlPrice">Price (KES)</label><input id="dlPrice" type="number" min="1" value="${esc(
            x.price || ""
          )}" required></div>
          <div><label for="dlMake">Make</label><input id="dlMake" value="${esc(
            x.make || ""
          )}" required></div>
          <div><label for="dlModel">Model</label><input id="dlModel" value="${esc(
            x.model || ""
          )}" required></div>
          <div><label for="dlKm">Mileage (km)</label><input id="dlKm" type="number" min="0" value="${esc(
            x.km ?? 0
          )}"></div>
          <div><label for="dlFuel">Fuel</label><input id="dlFuel" value="${esc(
            x.fuel || ""
          )}"></div>
          <div class="full"><label for="dlLocation">Location</label><input id="dlLocation" value="${esc(
            x.yard_location || ""
          )}"></div>
          <div class="full"><label for="dlDesc">Description</label><textarea id="dlDesc" rows="4">${esc(
            stripGarageCheckMarker(x.description)
          )}</textarea></div>
          <div class="full" style="margin-top:6px">
            <label for="dlGarageChecked" style="display:flex;align-items:center;gap:9px;padding:10px 12px;border:1px solid var(--ad-line);border-radius:10px;background:var(--ad-surface-2);cursor:pointer;text-transform:none;letter-spacing:0;font-size:13px;font-weight:600;color:var(--ad-ink)">
              <input id="dlGarageChecked" type="checkbox" ${isGarageChecked(x) ? "checked" : ""} style="width:16px;height:16px;margin:0;accent-color:#44b96e;flex:0 0 auto">
              <span>Verified 3 Pedals Garage Pre-Purchase Inspection (displays &ldquo;Checked&rdquo; badge)</span>
            </label>
          </div>
        </div>
        <div class="editor-actions">
          <button type="submit" class="primary" id="dlSaveSpecs">Save spec edits</button>
        </div>
      </form>`;

    const footerHtml = `
      ${
        x.status !== "approved"
          ? `<button type="button" class="approve" id="dlApproveBtn">Approve &amp; publish</button>`
          : ""
      }
      ${
        x.status !== "rejected"
          ? `<button type="button" class="reject" id="dlRejectBtn">Reject</button>`
          : ""
      }
      <button type="button" class="danger" id="dlDeleteBtn">Delete</button>`;

    openDrawer({
      eyebrow: opts.triage ? "Quick triage · Vehicle listing" : "Edit vehicle specs",
      title,
      subtitle: `${seller} · Submitted ${A.fmtDate(x.created_at)}`,
      bodyHtml,
      footerHtml,
      onMount: (drawer) => {
        drawer.querySelector("#drawerEditListingForm")?.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const saveBtn = drawer.querySelector("#dlSaveSpecs");
          if (saveBtn) saveBtn.disabled = true;
          const garageChecked = Boolean(drawer.querySelector("#dlGarageChecked")?.checked);
          const payload = {
            year: Number(drawer.querySelector("#dlYear")?.value) || x.year,
            price: Number(drawer.querySelector("#dlPrice")?.value) || x.price,
            make: drawer.querySelector("#dlMake")?.value.trim() || x.make,
            model: drawer.querySelector("#dlModel")?.value.trim() || x.model,
            km: Number(drawer.querySelector("#dlKm")?.value || 0),
            fuel: drawer.querySelector("#dlFuel")?.value.trim() || "",
            yard_location: drawer.querySelector("#dlLocation")?.value.trim() || "",
            description: applyGarageCheckMarker(drawer.querySelector("#dlDesc")?.value || "", garageChecked),
          };
          const { error } = await sb.from("listings").update(payload).eq("id", x.id);
          if (saveBtn) saveBtn.disabled = false;
          if (error) {
            showNotice("Could not save vehicle specs: " + error.message, "err");
            return;
          }
          await recordAdminAudit(
            "edit_vehicle_listing",
            "vehicle_listing",
            x.id,
            `Updated specs for ${payload.year} ${payload.make} ${payload.model}`
          );
          toast("Vehicle specs saved.", "ok");
          await loadListings({ silent: true });
        });

        drawer.querySelector("#dlApproveBtn")?.addEventListener("click", async () => {
          if (await moderateListing(x.id, "approve")) closeDrawer();
        });
        drawer.querySelector("#dlRejectBtn")?.addEventListener("click", async () => {
          if (await moderateListing(x.id, "reject")) closeDrawer();
        });
        drawer.querySelector("#dlDeleteBtn")?.addEventListener("click", async () => {
          if (await moderateListing(x.id, "delete")) closeDrawer();
        });
      },
    });
  }

  /* ===== Bulk Actions ===== */
  async function runBulkModeration(targetStatus) {
    const ids = [...selectedIds];
    if (!ids.length) return;
    let reason = "";
    if (targetStatus === "rejected") {
      const res = await prompt({
        eyebrow: "BULK REJECTION",
        title: `Reject ${ids.length} selected listing${ids.length === 1 ? "" : "s"}?`,
        message: "Selected listings will be removed from public view.",
        label: "Rejection reason (optional, saved to Audit History)",
        placeholder: "Reason for bulk rejection…",
        confirmText: `Reject ${ids.length} listing${ids.length === 1 ? "" : "s"}`,
        danger: true,
      });
      if (res === null) return;
      reason = res;
    } else {
      const ok = await confirm({
        eyebrow: "BULK APPROVAL",
        title: `Approve ${ids.length} selected listing${ids.length === 1 ? "" : "s"}?`,
        message: "All selected vehicles will go live immediately on the public marketplace.",
        confirmText: `Approve ${ids.length} listing${ids.length === 1 ? "" : "s"}`,
      });
      if (!ok) return;
    }

    const { error } = await sb
      .from("listings")
      .update({ status: targetStatus })
      .in("id", ids);
    if (error) {
      showNotice("Bulk update failed: " + error.message, "err");
      return;
    }

    await recordAdminAudit(
      targetStatus === "approved" ? "bulk_approve_listings" : "bulk_reject_listings",
      "vehicle_listing",
      ids.slice(0, 5).join(","),
      `Bulk ${targetStatus} ${ids.length} listings${reason ? " — Reason: " + reason : ""}`
    );

    selectedIds.clear();
    toast(`${ids.length} listing${ids.length === 1 ? "" : "s"} updated to ${targetStatus}.`, "ok");
    await loadListings({ silent: true });
    window.ThreePedalsAdminOverview?.loadOverview?.({ silent: true });
    window.ThreePedalsAdminRequests?.loadRequestsInbox?.({ silent: true });
  }

  function exportFilteredListings() {
    const { list } = getFilteredListings();
    const columns = [
      ["Listing ID", "id"],
      ["Status", "status"],
      ["Seller type", "seller_type"],
      ["Yard name", "yard_name"],
      ["Seller name", "seller_name"],
      ["Seller phone", "seller_phone"],
      ["Seller email", "seller_email"],
      ["Location", "yard_location"],
      ["Year", "year"],
      ["Make", "make"],
      ["Model", "model"],
      ["Price (KES)", "price"],
      ["Mileage (km)", "km"],
      ["Fuel", "fuel"],
      ["Created at", "created_at"],
    ];
    downloadCsv(
      `3-pedals-vehicle-listings-${new Date().toISOString().slice(0, 10)}.csv`,
      columns.map((c) => c[0]),
      list.map((row) => columns.map((c) => row[c[1]]))
    );
    toast(`Exported ${list.length} listing${list.length === 1 ? "" : "s"}.`, "ok");
  }

  /* ===== Event Listeners ===== */
  document.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => setFilter(btn.dataset.filter));
  });

  $("listingSearch")?.addEventListener(
    "input",
    debounce(() => {
      currentPage = 1;
      renderListings();
    }, 150)
  );
  $("listingMakeFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderListings();
  });
  $("listingSellerFilter")?.addEventListener("change", () => {
    currentPage = 1;
    renderListings();
  });
  $("listingSort")?.addEventListener("change", () => {
    currentPage = 1;
    renderListings();
  });
  $("clearListingSearch")?.addEventListener("click", () => {
    if ($("listingSearch")) $("listingSearch").value = "";
    if ($("listingMakeFilter")) $("listingMakeFilter").value = "all";
    if ($("listingSellerFilter")) $("listingSellerFilter").value = "all";
    if ($("listingSort")) $("listingSort").value = "newest";
    currentPage = 1;
    renderListings();
  });
  $("exportListings")?.addEventListener("click", exportFilteredListings);

  $("listings")?.addEventListener("change", (e) => {
    const cb = e.target.closest("[data-select-listing]");
    if (!cb) return;
    if (cb.checked) selectedIds.add(cb.dataset.selectListing);
    else selectedIds.delete(cb.dataset.selectListing);
    const { list } = getFilteredListings();
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    updateBulkBar(list.slice(startIdx, startIdx + PAGE_SIZE));
  });

  $("listings")?.addEventListener("click", async (e) => {
    const view = e.target.closest("[data-view]");
    if (view) {
      view.closest(".listing")?.classList.toggle("open");
      return;
    }
    const edit = e.target.closest("[data-edit-listing]");
    if (edit) {
      openListingDrawer(edit.dataset.editListing);
      return;
    }
    const act = e.target.closest("[data-action]");
    if (!act) return;
    act.disabled = true;
    await moderateListing(act.dataset.id, act.dataset.action);
    if (act.isConnected) act.disabled = false;
  });

  $("listingsPagination")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-list-page]");
    if (!btn || btn.disabled) return;
    currentPage = Number(btn.dataset.listPage) || 1;
    renderListings();
    $("listingsPanel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("bulkSelectVisible")?.addEventListener("click", () => {
    const { list } = getFilteredListings();
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pageItems = list.slice(startIdx, startIdx + PAGE_SIZE);
    const allSelected =
      pageItems.length > 0 && pageItems.every((item) => selectedIds.has(String(item.id)));
    pageItems.forEach((item) => {
      if (allSelected) selectedIds.delete(String(item.id));
      else selectedIds.add(String(item.id));
    });
    renderListings();
  });
  $("bulkClearBtn")?.addEventListener("click", () => {
    selectedIds.clear();
    renderListings();
  });
  $("bulkApproveBtn")?.addEventListener("click", () => runBulkModeration("approved"));
  $("bulkRejectBtn")?.addEventListener("click", () => runBulkModeration("rejected"));

  A.registerLoader("listingsPanel", loadListings);
  window.ThreePedalsAdminListings = {
    loadListings,
    renderListings,
    setFilter,
    openListingDrawer,
  };
})();
