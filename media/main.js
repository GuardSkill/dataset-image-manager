(function () {
  const vscode = acquireVsCodeApi();
  const state = {
    items: [],
    activeId: null,
    contextId: null,
    thumbSize: 150,
    overscanRows: 2,
    lastRangeKey: "",
    lightboxOpen: false
  };

  const grid = document.getElementById("grid");
  const gridScroll = document.getElementById("grid-scroll");
  const folderName = document.getElementById("folder-name");
  const previewImage = document.getElementById("preview-image");
  const lightboxName = document.getElementById("lightbox-name");
  const lightboxPath = document.getElementById("lightbox-path");
  const previewStatus = document.getElementById("preview-status");
  const lightbox = document.getElementById("lightbox");
  const lightboxBackdrop = document.getElementById("lightbox-backdrop");
  const closeButton = document.getElementById("close-button");
  const deleteButton = document.getElementById("delete-button");
  const openButton = document.getElementById("open-button");
  const prevButton = document.getElementById("nav-prev");
  const nextButton = document.getElementById("nav-next");
  const labelChip = document.getElementById("label-chip");
  const labelPopover = document.getElementById("label-popover");
  const labelText = document.getElementById("label-text");
  const labelTranslation = document.getElementById("label-translation");
  const copyLabelButton = document.getElementById("copy-label-button");
  const translateLabelButton = document.getElementById("translate-label-button");
  const contextMenu = document.getElementById("context-menu");
  const contextDelete = document.getElementById("context-delete");
  const contextOpen = document.getElementById("context-open");
  const thumbSizeInput = document.getElementById("thumb-size");

  function currentItem() {
    return state.items.find((item) => item.id === state.activeId) || null;
  }

  function currentIndex() {
    return state.items.findIndex((item) => item.id === state.activeId);
  }

  function escapeHtml(text) {
    return text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function setActive(id) {
    state.activeId = id;
    ensureActiveVisible();
    renderGrid();
    renderLightbox();
  }

  function openLightbox(id) {
    setActive(id);
    state.lightboxOpen = true;
    lightbox.classList.remove("hidden");
    document.body.classList.add("lightbox-open");
    renderLightbox();
  }

  function closeLightbox() {
    state.lightboxOpen = false;
    lightbox.classList.add("hidden");
    document.body.classList.remove("lightbox-open");
    hideLabelPopover();
  }

  function hideLabelPopover() {
    labelPopover.classList.add("hidden");
  }

  function openContextMenu(x, y) {
    contextMenu.style.left = `${x}px`;
    contextMenu.style.top = `${y}px`;
    contextMenu.classList.remove("hidden");
  }

  function closeContextMenu() {
    contextMenu.classList.add("hidden");
    state.contextId = null;
  }

  function ensureActiveVisible() {
    const index = currentIndex();
    if (index < 0) {
      return;
    }
    const layout = getGridLayout();
    const row = Math.floor(index / layout.columns);
    const top = row * layout.rowHeight;
    const bottom = top + layout.rowHeight;
    if (top < gridScroll.scrollTop) {
      gridScroll.scrollTop = top;
    } else if (bottom > gridScroll.scrollTop + gridScroll.clientHeight) {
      gridScroll.scrollTop = bottom - gridScroll.clientHeight;
    }
  }

  function getGridLayout() {
    const gridWidth = Math.max(220, gridScroll.clientWidth - 28);
    const gap = 12;
    const cardWidth = state.thumbSize;
    const columns = Math.max(1, Math.floor((gridWidth + gap) / (cardWidth + gap)));
    const rowHeight = cardWidth + 44;
    return { columns, rowHeight, cardWidth, gap };
  }

  function renderGrid() {
    const layout = getGridLayout();
    const totalRows = Math.ceil(state.items.length / layout.columns);
    const scrollTop = gridScroll.scrollTop;
    const viewportHeight = gridScroll.clientHeight;
    const startRow = Math.max(0, Math.floor(scrollTop / layout.rowHeight) - state.overscanRows);
    const endRow = Math.min(
      totalRows,
      Math.ceil((scrollTop + viewportHeight) / layout.rowHeight) + state.overscanRows
    );
    const startIndex = startRow * layout.columns;
    const endIndex = Math.min(state.items.length, endRow * layout.columns);
    const rangeKey = `${layout.columns}:${startIndex}:${endIndex}:${state.activeId}:${state.thumbSize}`;
    if (rangeKey === state.lastRangeKey) {
      return;
    }
    state.lastRangeKey = rangeKey;

    grid.innerHTML = "";
    grid.style.height = `${Math.max(totalRows * layout.rowHeight, gridScroll.clientHeight)}px`;

    for (let index = startIndex; index < endIndex; index += 1) {
      const item = state.items[index];
      const row = Math.floor(index / layout.columns);
      const column = index % layout.columns;
      const button = document.createElement("button");
      button.className = `thumb ${item.id === state.activeId ? "active" : ""}`;
      button.dataset.id = item.id;
      button.style.width = `${layout.cardWidth}px`;
      button.style.left = `${column * (layout.cardWidth + layout.gap)}px`;
      button.style.top = `${row * layout.rowHeight}px`;
      button.innerHTML = `
        <img src="${item.webviewSrc}" alt="${escapeHtml(item.name)}" loading="lazy" decoding="async" />
        <span class="thumb-name">${escapeHtml(item.name)}</span>
      `;
      button.addEventListener("click", () => openLightbox(item.id));
      button.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        state.contextId = item.id;
        openContextMenu(event.clientX, event.clientY);
      });
      grid.appendChild(button);
    }
  }

  function renderLightbox() {
    const item = currentItem();
    if (!state.lightboxOpen || !item) {
      previewImage.removeAttribute("src");
      previewImage.alt = "";
      lightboxName.textContent = "";
      lightboxPath.textContent = "";
      previewStatus.textContent = "";
      hideLabelPopover();
      return;
    }

    const index = currentIndex();
    previewImage.src = item.webviewSrc;
    previewImage.alt = item.name;
    lightboxName.textContent = item.name;
    lightboxPath.textContent = item.absPath;
    previewStatus.textContent = `${index + 1} / ${state.items.length}`;
    labelText.textContent = item.labelText || "No label file found.";
    labelTranslation.textContent = "";
    labelTranslation.classList.add("hidden");
    prevButton.disabled = index <= 0;
    nextButton.disabled = index < 0 || index >= state.items.length - 1;
  }

  function moveActive(step) {
    const index = currentIndex();
    if (index < 0) {
      return;
    }
    const next = state.items[index + step];
    if (next) {
      setActive(next.id);
    }
  }

  function deleteCurrent(id) {
    if (!id) {
      return;
    }
    vscode.postMessage({ type: "delete-item", id });
  }

  function openCurrent(id) {
    const item = state.items.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    vscode.postMessage({ type: "open-file", path: item.absPath });
  }

  function applyLayout() {
    document.documentElement.style.setProperty("--thumb-size", `${state.thumbSize}px`);
    thumbSizeInput.value = String(state.thumbSize);
    state.lastRangeKey = "";
    renderGrid();
  }

  deleteButton.addEventListener("click", () => deleteCurrent(state.activeId));
  openButton.addEventListener("click", () => openCurrent(state.activeId));
  closeButton.addEventListener("click", () => closeLightbox());
  prevButton.addEventListener("click", () => moveActive(-1));
  nextButton.addEventListener("click", () => moveActive(1));
  lightboxBackdrop.addEventListener("click", () => closeLightbox());

  contextDelete.addEventListener("click", () => {
    deleteCurrent(state.contextId);
    closeContextMenu();
  });
  contextOpen.addEventListener("click", () => {
    openCurrent(state.contextId);
    closeContextMenu();
  });

  labelChip.addEventListener("mouseenter", () => labelPopover.classList.remove("hidden"));
  labelPopover.addEventListener("mouseenter", () => labelPopover.classList.remove("hidden"));
  labelChip.addEventListener("mouseleave", () =>
    setTimeout(() => {
      if (!labelPopover.matches(":hover")) {
        hideLabelPopover();
      }
    }, 60)
  );
  labelPopover.addEventListener("mouseleave", () => hideLabelPopover());

  labelChip.addEventListener("click", (event) => {
    event.preventDefault();
    const item = currentItem();
    if (!item) {
      return;
    }
    vscode.postMessage({ type: "copy-label", text: item.labelText || "" });
  });

  labelChip.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    const item = currentItem();
    if (!item) {
      return;
    }
    vscode.postMessage({ type: "translate-label", id: item.id, text: item.labelText || "" });
  });

  copyLabelButton.addEventListener("click", () => {
    const item = currentItem();
    if (!item) {
      return;
    }
    vscode.postMessage({ type: "copy-label", text: item.labelText || "" });
  });

  translateLabelButton.addEventListener("click", () => {
    const item = currentItem();
    if (!item) {
      return;
    }
    vscode.postMessage({ type: "translate-label", id: item.id, text: item.labelText || "" });
  });

  thumbSizeInput.addEventListener("input", () => {
    state.thumbSize = Number(thumbSizeInput.value);
    applyLayout();
  });

  document.addEventListener("click", (event) => {
    if (!contextMenu.contains(event.target)) {
      closeContextMenu();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!state.lightboxOpen) {
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteCurrent(state.activeId);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeLightbox();
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveActive(1);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveActive(-1);
    }
  });

  gridScroll.addEventListener("scroll", () => {
    renderGrid();
  });

  const resizeObserver = new ResizeObserver(() => {
    state.lastRangeKey = "";
    renderGrid();
  });
  resizeObserver.observe(gridScroll);

  window.addEventListener("message", (event) => {
    const message = event.data;

    if (message.type === "dataset") {
      state.items = message.items;
      folderName.textContent = message.folderName;
      state.activeId = message.focusPath || message.items[0]?.id || null;
      applyLayout();
      renderGrid();
      renderLightbox();
      return;
    }

    if (message.type === "deleted") {
      const index = state.items.findIndex((item) => item.id === message.id);
      if (index >= 0) {
        state.items.splice(index, 1);
      }
      if (state.activeId === message.id) {
        state.activeId = state.items[index]?.id || state.items[index - 1]?.id || state.items[0]?.id || null;
      }
      if (!state.items.length) {
        closeLightbox();
      }
      state.lastRangeKey = "";
      renderGrid();
      renderLightbox();
      return;
    }

    if (message.type === "translated-label") {
      const item = state.items.find((entry) => entry.id === message.id);
      if (!item || item.id !== state.activeId) {
        return;
      }
      labelTranslation.textContent = message.translated || "";
      labelTranslation.classList.remove("hidden");
      labelPopover.classList.remove("hidden");
    }
  });

  vscode.postMessage({ type: "ready" });
})();
