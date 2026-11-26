(function (globalScope) {
  'use strict';

  const MAX_FILES = 36;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function readFileAsText(file) {
    if (typeof file.text === 'function') {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read ' + file.name));
      reader.readAsText(file);
    });
  }

  function fileKey(file) {
    return file.name + '|' + file.size + '|' + file.lastModified;
  }

  function round2(num) {
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function isSafeHttpsUrl(url) {
    return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url.trim());
  }

  function createChevronIcon(className) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', 'M9 5l7 7-7 7');
    svg.appendChild(path);
    return svg;
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // Fall through to execCommand fallback (common on file:// origins)
      }
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_err) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function initApp() {
    const Analyzer = globalScope.Trace && globalScope.Trace.Analyzer;
    const EmailTemplates = globalScope.Trace && globalScope.Trace.EmailTemplates;
    if (!Analyzer || !EmailTemplates) return;

    const mainContainer = document.getElementById('main-container');
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const uploadPrompt = document.getElementById('upload-prompt');
    const fileSelected = document.getElementById('file-selected');
    const fileNameDisplay = document.getElementById('file-name');
    const fileSizeDisplay = document.getElementById('file-size');
    const fileChipsList = document.getElementById('file-chips-list');
    const removeFileBtn = document.getElementById('remove-file');
    const analyzeBtn = document.getElementById('analyze-btn');
    const statusBox = document.getElementById('status-box');
    const resultsSection = document.getElementById('results-section');
    const subscriptionsList = document.getElementById('subscriptions-list');

    // Scan summary strip
    const scanSummary = document.getElementById('scan-summary');
    const scanSummaryMain = document.getElementById('scan-summary-main');
    const scanSummaryNote = document.getElementById('scan-summary-note');

    // Metric cards & header controls
    const metricMonthly = document.getElementById('metric-monthly');
    const metricAnnual = document.getElementById('metric-annual');
    const metricHikes = document.getElementById('metric-hikes');
    const metricHikeExtra = document.getElementById('metric-hike-extra');
    const subCountBadge = document.getElementById('sub-count-badge');

    const filterAllBtn = document.getElementById('filter-all');
    const filterHikesBtn = document.getElementById('filter-hikes');
    const sortHikesFirstBtn = document.getElementById('sort-hikes-first');
    const sortHighestCostBtn = document.getElementById('sort-highest-cost');

    // Dismissed footer bar
    const dismissedBar = document.getElementById('dismissed-bar');
    const dismissedToggle = document.getElementById('dismissed-toggle');
    const dismissedCountLabel = document.getElementById('dismissed-count-label');
    const restoreAllBtn = document.getElementById('restore-all-btn');
    const dismissedPills = document.getElementById('dismissed-pills');

    // Modal elements
    const emailModal = document.getElementById('email-modal');
    const modalKicker = document.getElementById('modal-kicker');
    const modalTitle = document.getElementById('modal-title');
    const closeModalBtn = document.getElementById('close-modal-btn');

    const selfServePanel = document.getElementById('self-serve-panel');
    const managePrimaryLink = document.getElementById('manage-primary-link');
    const cancelStepsBox = document.getElementById('cancel-steps-box');
    const cancelStepsText = document.getElementById('cancel-steps-text');
    const toggleFallbackEmailBtn = document.getElementById('toggle-fallback-email');

    const modalTabs = document.getElementById('modal-tabs');
    const tabNegotiate = document.getElementById('tab-negotiate');
    const tabCancel = document.getElementById('tab-cancel');

    const formatTabs = document.getElementById('format-tabs');
    const formatEmailBtn = document.getElementById('format-email');
    const formatChatBtn = document.getElementById('format-chat');

    const draftContainer = document.getElementById('draft-container');
    const subjectFieldGroup = document.getElementById('subject-field-group');
    const emailSubject = document.getElementById('email-subject');
    const emailBodyLabel = document.getElementById('email-body-label');
    const emailBody = document.getElementById('email-body');
    const copyEmailBtn = document.getElementById('copy-email-btn');
    const mailtoBtn = document.getElementById('mailto-btn');

    const contactAccountWrap = document.getElementById('contact-account-wrap');
    const contactAccountLink = document.getElementById('contact-account-link');

    let currentFiles = [];
    let allSubscriptions = [];
    let lastStats = null;
    let dismissedIds = new Set();
    let expandedIds = new Set();
    let activeFilter = 'all'; // 'all' | 'hikes'
    let activeSort = 'hikes-first'; // 'hikes-first' | 'highest-cost'
    let dismissedExpanded = false;

    // Modal state
    let activeSubId = null;
    let activeModalAction = 'cancel'; // 'negotiate' | 'cancel'
    let activeModalFormat = 'email'; // 'email' | 'chat'
    let selfServeFallbackOpen = false;
    let copyTimer = null;

    function showStatus(message) {
      statusBox.textContent = message;
      statusBox.classList.remove('hidden');
    }

    function hideStatus() {
      statusBox.textContent = '';
      statusBox.classList.add('hidden');
    }

    function setAnalyzeReady(isReady, label) {
      analyzeBtn.disabled = !isReady;
      analyzeBtn.textContent = label;
      analyzeBtn.classList.toggle('ready', isReady);
      analyzeBtn.classList.toggle('disabled', !isReady);
    }

    function resetBodyScroll() {
      emailBody.scrollTop = 0;
      if (typeof globalScope.requestAnimationFrame === 'function') {
        globalScope.requestAnimationFrame(() => {
          emailBody.scrollTop = 0;
        });
      }
    }

    function renderSelectedFiles() {
      if (currentFiles.length === 0) {
        uploadPrompt.classList.remove('hidden');
        fileSelected.classList.add('hidden');
        fileChipsList.textContent = '';
        setAnalyzeReady(false, 'Select CSV files to analyze');
        return;
      }

      const totalKB = (currentFiles.reduce((sum, f) => sum + f.size, 0) / 1024).toFixed(1);
      fileNameDisplay.textContent =
        currentFiles.length === 1
          ? currentFiles[0].name
          : currentFiles.length + ' CSV files selected';
      fileSizeDisplay.textContent =
        totalKB + ' KB total · ' + currentFiles.length + ' / ' + MAX_FILES + ' max';

      fileChipsList.textContent = '';
      const fragment = document.createDocumentFragment();

      for (let i = 0; i < currentFiles.length; i++) {
        const file = currentFiles[i];
        const key = fileKey(file);

        const chip = document.createElement('span');
        chip.className = 'file-chip';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'file-chip-name';
        nameSpan.textContent = file.name;
        nameSpan.title = file.name;

        const removeChipBtn = document.createElement('button');
        removeChipBtn.type = 'button';
        removeChipBtn.className = 'file-chip-remove';
        removeChipBtn.textContent = '×';
        removeChipBtn.setAttribute('aria-label', 'Remove ' + file.name);
        removeChipBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          currentFiles = currentFiles.filter((f) => fileKey(f) !== key);
          renderSelectedFiles();
          hideStatus();
        });

        chip.appendChild(nameSpan);
        chip.appendChild(removeChipBtn);
        fragment.appendChild(chip);
      }

      fileChipsList.appendChild(fragment);
      uploadPrompt.classList.add('hidden');
      fileSelected.classList.remove('hidden');

      const btnLabel =
        currentFiles.length === 1
          ? 'Analyze Statement'
          : 'Analyze ' + currentFiles.length + ' Statements';
      setAnalyzeReady(true, btnLabel);
    }

    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    fileInput.addEventListener('click', (e) => e.stopPropagation());

    dropZone.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      fileInput.click();
    });

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-active');
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('drag-active');
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-active');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFiles(e.dataTransfer.files);
      }
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        handleFiles(fileInput.files);
        fileInput.value = '';
      }
    });

    function handleFiles(fileList) {
      const incoming = Array.from(fileList);
      const validCsvs = incoming.filter((f) => f.name.toLowerCase().endsWith('.csv'));

      if (validCsvs.length === 0) {
        showStatus('Please upload valid .CSV bank statement files.');
        return;
      }

      const existingKeys = new Set(currentFiles.map(fileKey));
      const additions = [];
      let duplicateSkipped = 0;

      for (let i = 0; i < validCsvs.length; i++) {
        const f = validCsvs[i];
        const k = fileKey(f);
        if (existingKeys.has(k)) {
          duplicateSkipped++;
          continue;
        }
        existingKeys.add(k);
        additions.push(f);
      }

      const remainingSlots = MAX_FILES - currentFiles.length;
      if (additions.length > remainingSlots) {
        const allowed = additions.slice(0, Math.max(0, remainingSlots));
        currentFiles = currentFiles.concat(allowed);
        renderSelectedFiles();
        showStatus(
          'Limit of ' +
            MAX_FILES +
            ' CSV files reached. Added ' +
            allowed.length +
            ' of ' +
            additions.length +
            ' new files.'
        );
        return;
      }

      currentFiles = currentFiles.concat(additions);
      renderSelectedFiles();

      const ignoredNonCsv = incoming.length - validCsvs.length;
      if (ignoredNonCsv > 0) {
        showStatus('Skipped ' + ignoredNonCsv + ' non-CSV file' + (ignoredNonCsv === 1 ? '' : 's') + '.');
      } else if (duplicateSkipped > 0 && additions.length === 0) {
        showStatus('Selected file' + (duplicateSkipped === 1 ? ' is' : 's are') + ' already queued.');
      } else {
        hideStatus();
      }
    }

    removeFileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      currentFiles = [];
      allSubscriptions = [];
      lastStats = null;
      dismissedIds = new Set();
      expandedIds = new Set();
      dismissedExpanded = false;
      activeSubId = null;
      fileInput.value = '';

      renderSelectedFiles();
      hideStatus();
      resultsSection.classList.add('hidden');
      scanSummary.classList.add('hidden');
      dismissedBar.classList.add('hidden');
      mainContainer.classList.remove('expanded');
      subscriptionsList.textContent = '';
    });

    analyzeBtn.addEventListener('click', async () => {
      if (currentFiles.length === 0) return;

      setAnalyzeReady(false, 'Analyzing statements locally...');
      showStatus('Parsing CSV files strictly in browser memory...');

      try {
        const loadedFiles = await Promise.all(
          currentFiles.map(async (file) => ({
            name: file.name,
            text: await readFileAsText(file)
          }))
        );

        const data = Analyzer.analyzeStatements(loadedFiles);
        allSubscriptions = data.subscriptions || [];
        lastStats = data.stats || null;
        dismissedIds = new Set();
        expandedIds = new Set();
        dismissedExpanded = false;
        activeFilter = 'all';
        activeSort = 'hikes-first';

        mainContainer.classList.add('expanded');
        resultsSection.classList.remove('hidden');
        renderScanSummary(lastStats);
        renderDashboardState();
        hideStatus();
      } catch (err) {
        const msg = err && err.message ? err.message : 'Unable to analyze files.';
        showStatus('Error: ' + msg);
      } finally {
        renderSelectedFiles();
      }
    });

    function renderScanSummary(stats) {
      if (!stats) {
        scanSummary.classList.add('hidden');
        return;
      }

      const filesCount = stats.files_processed || 0;
      const parsedCount = stats.transactions_parsed || 0;
      const dupesCount = stats.duplicates_removed || 0;
      const emptyFiles = Array.isArray(stats.empty_files) ? stats.empty_files : [];

      const parts = [
        filesCount + (filesCount === 1 ? ' file scanned' : ' files scanned'),
        parsedCount.toLocaleString('en-US') + (parsedCount === 1 ? ' expense parsed' : ' expenses parsed')
      ];
      if (dupesCount > 0) {
        parts.push(dupesCount + (dupesCount === 1 ? ' duplicate removed' : ' duplicates removed'));
      } else if (filesCount > 1) {
        parts.push('0 duplicates removed');
      }

      scanSummaryMain.textContent = parts.join(' · ');

      if (emptyFiles.length > 0) {
        const previewNames = emptyFiles.slice(0, 2).join(', ');
        const extraSuffix = emptyFiles.length > 2 ? ' +' + (emptyFiles.length - 2) + ' more' : '';
        scanSummaryNote.textContent =
          emptyFiles.length +
          (emptyFiles.length === 1 ? ' file had 0 expenses (' : ' files had 0 expenses (') +
          previewNames +
          extraSuffix +
          ')';
        scanSummaryNote.classList.remove('hidden');
      } else {
        scanSummaryNote.textContent = '';
        scanSummaryNote.classList.add('hidden');
      }

      scanSummary.classList.remove('hidden');
    }

    function getSortedSubscriptions(items) {
      const copy = items.slice();
      if (activeSort === 'highest-cost') {
        copy.sort((a, b) => b.monthly_equivalent - a.monthly_equivalent);
        return copy;
      }

      copy.sort((a, b) => {
        const aHike = a.price_hike ? 1 : 0;
        const bHike = b.price_hike ? 1 : 0;
        if (aHike !== bHike) return bHike - aHike;
        if (aHike && bHike) {
          const aExtra = Number(a.extra_annual_hike || 0);
          const bExtra = Number(b.extra_annual_hike || 0);
          if (aExtra !== bExtra) return bExtra - aExtra;
        }
        return b.monthly_equivalent - a.monthly_equivalent;
      });
      return copy;
    }

    function updateControlStates(activeCount, hikeCount) {
      filterAllBtn.textContent = 'All (' + activeCount + ')';
      filterHikesBtn.textContent = 'Price Hikes (' + hikeCount + ')';

      const isAll = activeFilter === 'all';
      filterAllBtn.classList.toggle('active', isAll);
      filterAllBtn.setAttribute('aria-selected', String(isAll));
      filterHikesBtn.classList.toggle('active', !isAll);
      filterHikesBtn.setAttribute('aria-selected', String(!isAll));

      const isHikesFirst = activeSort === 'hikes-first';
      sortHikesFirstBtn.classList.toggle('active', isHikesFirst);
      sortHikesFirstBtn.setAttribute('aria-pressed', String(isHikesFirst));
      sortHighestCostBtn.classList.toggle('active', !isHikesFirst);
      sortHighestCostBtn.setAttribute('aria-pressed', String(!isHikesFirst));
    }

    function updateMetrics(activeSubs) {
      let totalAnnual = 0;
      let hikeCount = 0;
      let extraAnnualHikes = 0;

      for (let i = 0; i < activeSubs.length; i++) {
        const sub = activeSubs[i];
        totalAnnual += Number(sub.annual_equivalent || 0);
        if (sub.price_hike) {
          hikeCount++;
          extraAnnualHikes += Number(sub.extra_annual_hike || 0);
        }
      }

      const totalMonthly = round2(totalAnnual / 12);
      const roundedAnnual = round2(totalAnnual);
      const roundedExtra = round2(extraAnnualHikes);

      metricMonthly.textContent = '$' + totalMonthly.toFixed(2);
      metricAnnual.textContent =
        '$' +
        roundedAnnual.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });
      metricHikes.textContent = hikeCount > 0 ? hikeCount + ' Detected' : 'None';
      metricHikeExtra.textContent =
        roundedExtra > 0
          ? '+$' + roundedExtra.toFixed(2) + '/yr extra cost'
          : 'No stealth increases found';
      subCountBadge.textContent =
        activeSubs.length + (activeSubs.length === 1 ? ' item' : ' items');

      updateControlStates(activeSubs.length, hikeCount);
    }

    function createHistoryPanel(sub) {
      const panel = document.createElement('div');
      panel.className = 'sub-history-panel';

      const history = Array.isArray(sub.history) ? sub.history : [];
      const heading = document.createElement('p');
      heading.className = 'history-heading';
      heading.textContent =
        'Charge History (' + history.length + (history.length === 1 ? ' charge)' : ' charges)');
      panel.appendChild(heading);

      const timeline = document.createElement('div');
      timeline.className = 'history-timeline';

      const hikeIdx =
        sub.price_hike && typeof sub.hike_index === 'number'
          ? sub.hike_index
          : -1;

      for (let i = 0; i < history.length; i++) {
        const item = history[i];
        const isHikeRow =
          sub.price_hike &&
          ((hikeIdx >= 0 && i === hikeIdx) ||
            (hikeIdx < 0 && sub.hike_iso_date && item.date === sub.hike_iso_date));

        const entry = document.createElement('div');
        entry.className = isHikeRow ? 'history-entry is-hike' : 'history-entry';

        const topRow = document.createElement('div');
        topRow.className = 'history-row-top';

        const dateWrap = document.createElement('div');
        dateWrap.className = 'history-date-wrap';

        const dateSpan = document.createElement('span');
        dateSpan.className = 'history-date';
        dateSpan.textContent = item.display_date || item.date;
        dateWrap.appendChild(dateSpan);

        if (isHikeRow && sub.previous_amount !== null) {
          const delta = round2(Number(item.amount) - Number(sub.previous_amount));
          if (delta > 0) {
            const deltaTag = document.createElement('span');
            deltaTag.className = 'history-delta-tag';
            deltaTag.textContent = '+$' + delta.toFixed(2) + ' · Hike';
            dateWrap.appendChild(deltaTag);
          }
        }

        const amtSpan = document.createElement('span');
        amtSpan.className = 'history-amount';
        amtSpan.textContent = '$' + Number(item.amount).toFixed(2);

        topRow.appendChild(dateWrap);
        topRow.appendChild(amtSpan);

        const metaLine = document.createElement('p');
        metaLine.className = 'history-meta';
        const metaParts = [];
        if (item.raw_merchant) metaParts.push(item.raw_merchant);
        if (item.source_file) metaParts.push(item.source_file);
        const metaText = metaParts.join(' · ');
        metaLine.textContent = metaText;
        metaLine.title = metaText;

        entry.appendChild(topRow);
        if (metaText) entry.appendChild(metaLine);
        timeline.appendChild(entry);
      }

      panel.appendChild(timeline);
      return panel;
    }

    function createSubscriptionItem(sub) {
      const isExpanded = expandedIds.has(sub.id);

      const wrapper = document.createElement('div');
      wrapper.className = isExpanded ? 'sub-item expanded' : 'sub-item';

      const row = document.createElement('div');
      row.className = 'sub-row';
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');
      row.setAttribute('aria-expanded', String(isExpanded));

      function toggleExpand() {
        if (expandedIds.has(sub.id)) {
          expandedIds.delete(sub.id);
        } else {
          expandedIds.add(sub.id);
        }
        renderDashboardState();
      }

      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        toggleExpand();
      });

      row.addEventListener('keydown', (e) => {
        if (e.target.closest('button')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleExpand();
        }
      });

      // Left column: chevron + name, optional hike badge, and billing metadata
      const left = document.createElement('div');
      left.className = 'sub-header-left';

      left.appendChild(createChevronIcon('sub-chevron'));

      const textCol = document.createElement('div');

      const topLine = document.createElement('div');
      topLine.className = 'sub-info-top';

      const nameEl = document.createElement('span');
      nameEl.className = 'sub-name';
      nameEl.textContent = sub.name;
      topLine.appendChild(nameEl);

      if (sub.price_hike && sub.previous_amount !== null) {
        const badge = document.createElement('span');
        badge.className = 'hike-badge';
        const hikeWhen = sub.hike_date ? ' (' + sub.hike_date + ')' : '';
        badge.textContent =
          '↑ Hike' +
          hikeWhen +
          ': $' +
          Number(sub.previous_amount).toFixed(2) +
          ' → $' +
          Number(sub.current_amount).toFixed(2);
        topLine.appendChild(badge);
      }

      const metaEl = document.createElement('p');
      metaEl.className = 'sub-meta';
      const chargeCountLabel =
        sub.charge_count ? ' · ' + sub.charge_count + ' charges' : '';
      metaEl.textContent =
        sub.frequency === 'Monthly'
          ? 'Monthly · Last billed ' + sub.last_billed + chargeCountLabel
          : sub.frequency +
            ' (~$' +
            Number(sub.monthly_equivalent).toFixed(2) +
            '/mo) · Last billed ' +
            sub.last_billed +
            chargeCountLabel;

      textCol.appendChild(topLine);
      textCol.appendChild(metaEl);
      left.appendChild(textCol);

      // Right column: category-aware action buttons + amount
      const right = document.createElement('div');
      right.className = 'sub-actions-wrap';

      const btnGroup = document.createElement('div');
      btnGroup.className = 'sub-btn-group';

      if (sub.action_mode === 'self_serve') {
        const manageBtn = document.createElement('button');
        manageBtn.type = 'button';
        manageBtn.className = 'btn-manage';
        manageBtn.textContent = 'Manage / Cancel';
        manageBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openActionModal(sub.id, 'cancel');
        });
        btnGroup.appendChild(manageBtn);
      } else {
        if (sub.price_hike && sub.previous_amount !== null) {
          const negotiateBtn = document.createElement('button');
          negotiateBtn.type = 'button';
          negotiateBtn.className = 'btn-negotiate';
          negotiateBtn.textContent = 'Negotiate';
          negotiateBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openActionModal(sub.id, 'negotiate');
          });
          btnGroup.appendChild(negotiateBtn);
        }

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn-cancel';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openActionModal(sub.id, 'cancel');
        });
        btnGroup.appendChild(cancelBtn);
      }

      const ignoreBtn = document.createElement('button');
      ignoreBtn.type = 'button';
      ignoreBtn.className = 'btn-ignore';
      ignoreBtn.textContent = 'Ignore';
      ignoreBtn.title = 'Dismiss false positive from this scan';
      ignoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dismissedIds.add(sub.id);
        expandedIds.delete(sub.id);
        renderDashboardState();
      });
      btnGroup.appendChild(ignoreBtn);

      const amountEl = document.createElement('span');
      amountEl.className = 'sub-amount';
      amountEl.textContent = '$' + Number(sub.current_amount).toFixed(2);

      right.appendChild(btnGroup);
      right.appendChild(amountEl);

      row.appendChild(left);
      row.appendChild(right);
      wrapper.appendChild(row);

      if (isExpanded) {
        wrapper.appendChild(createHistoryPanel(sub));
      }

      return wrapper;
    }

    function renderDismissedBar(dismissedSubs) {
      if (dismissedSubs.length === 0) {
        dismissedBar.classList.add('hidden');
        dismissedBar.classList.remove('expanded');
        dismissedPills.textContent = '';
        return;
      }

      dismissedBar.classList.remove('hidden');
      dismissedBar.classList.toggle('expanded', dismissedExpanded);
      dismissedToggle.setAttribute('aria-expanded', String(dismissedExpanded));
      dismissedCountLabel.textContent =
        dismissedSubs.length + (dismissedSubs.length === 1 ? ' ignored item' : ' ignored items');

      dismissedPills.classList.toggle('hidden', !dismissedExpanded);
      dismissedPills.textContent = '';

      if (dismissedExpanded) {
        const fragment = document.createDocumentFragment();
        for (let i = 0; i < dismissedSubs.length; i++) {
          const sub = dismissedSubs[i];
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'restore-pill';
          pill.textContent =
            '↺ ' + sub.name + ' ($' + Number(sub.current_amount).toFixed(2) + ')';
          pill.title = 'Restore ' + sub.name;
          pill.addEventListener('click', () => {
            dismissedIds.delete(sub.id);
            renderDashboardState();
          });
          fragment.appendChild(pill);
        }
        dismissedPills.appendChild(fragment);
      }
    }

    function renderDashboardState() {
      const activeSubs = allSubscriptions.filter((s) => !dismissedIds.has(s.id));
      const dismissedSubs = allSubscriptions.filter((s) => dismissedIds.has(s.id));

      updateMetrics(activeSubs);
      renderDismissedBar(dismissedSubs);

      const filtered =
        activeFilter === 'hikes'
          ? activeSubs.filter((s) => s.price_hike)
          : activeSubs;

      const sorted = getSortedSubscriptions(filtered);
      subscriptionsList.textContent = '';

      if (sorted.length === 0) {
        const emptyEl = document.createElement('p');
        emptyEl.className = 'empty-state';
        if (allSubscriptions.length === 0) {
          emptyEl.textContent = 'No recurring subscriptions detected in the uploaded statements.';
        } else if (activeSubs.length === 0) {
          emptyEl.textContent = 'All detected items are currently ignored. Restore items below to view them.';
        } else {
          emptyEl.textContent = 'No price hikes detected among active subscriptions.';
        }
        subscriptionsList.appendChild(emptyEl);
        return;
      }

      const fragment = document.createDocumentFragment();
      for (let i = 0; i < sorted.length; i++) {
        fragment.appendChild(createSubscriptionItem(sorted[i]));
      }
      subscriptionsList.appendChild(fragment);
    }

    filterAllBtn.addEventListener('click', () => {
      if (activeFilter !== 'all') {
        activeFilter = 'all';
        renderDashboardState();
      }
    });

    filterHikesBtn.addEventListener('click', () => {
      if (activeFilter !== 'hikes') {
        activeFilter = 'hikes';
        renderDashboardState();
      }
    });

    sortHikesFirstBtn.addEventListener('click', () => {
      if (activeSort !== 'hikes-first') {
        activeSort = 'hikes-first';
        renderDashboardState();
      }
    });

    sortHighestCostBtn.addEventListener('click', () => {
      if (activeSort !== 'highest-cost') {
        activeSort = 'highest-cost';
        renderDashboardState();
      }
    });

    dismissedToggle.addEventListener('click', () => {
      dismissedExpanded = !dismissedExpanded;
      renderDashboardState();
    });

    restoreAllBtn.addEventListener('click', () => {
      dismissedIds.clear();
      dismissedExpanded = false;
      renderDashboardState();
    });

    function updateTabStyles(activeAction) {
      const isNegotiate = activeAction === 'negotiate';
      tabNegotiate.classList.toggle('active', isNegotiate);
      tabCancel.classList.toggle('active', !isNegotiate);
    }

    function updateFormatTabStyles(activeFmt) {
      const isEmail = activeFmt === 'email';
      formatEmailBtn.classList.toggle('active', isEmail);
      formatEmailBtn.setAttribute('aria-selected', String(isEmail));
      formatChatBtn.classList.toggle('active', !isEmail);
      formatChatBtn.setAttribute('aria-selected', String(!isEmail));
    }

    function updateMailtoLink() {
      const subj = encodeURIComponent(emailSubject.value);
      const body = encodeURIComponent(emailBody.value);
      mailtoBtn.href = 'mailto:?subject=' + subj + '&body=' + body;
    }

    function populateDraftFields(sub, actionType, formatType) {
      const payload = {
        name: sub.name,
        current_amount: sub.current_amount,
        previous_amount: sub.previous_amount,
        price_hike: sub.price_hike,
        hike_date: sub.hike_date,
        frequency: sub.frequency,
        action_type: actionType
      };

      if (formatType === 'chat') {
        const script = EmailTemplates.buildChatScript(payload);
        subjectFieldGroup.classList.add('hidden');
        emailBodyLabel.textContent = 'Live Chat / Retention Script (Editable)';
        emailBody.value = script.body;
        copyEmailBtn.textContent = 'Copy Script';
        mailtoBtn.classList.add('hidden');
      } else {
        const draft = EmailTemplates.buildEmailDraft(payload);
        subjectFieldGroup.classList.remove('hidden');
        emailBodyLabel.textContent = 'Message Body (Editable)';
        emailSubject.value = draft.subject;
        emailBody.value = draft.body;
        copyEmailBtn.textContent = 'Copy Email';
        mailtoBtn.classList.remove('hidden');
        updateMailtoLink();
      }

      resetBodyScroll();
    }

    function renderModalState() {
      const sub = allSubscriptions.find((s) => s.id === activeSubId);
      if (!sub) return;

      const isSelfServe = sub.action_mode === 'self_serve';
      const hasSafeUrl = isSafeHttpsUrl(sub.manage_url);

      if (isSelfServe) {
        modalKicker.textContent = 'Self-Serve Billing';
        modalTitle.textContent = 'Manage ' + sub.name;

        selfServePanel.classList.remove('hidden');
        modalTabs.classList.add('hidden');
        formatTabs.classList.add('hidden');
        contactAccountWrap.classList.add('hidden');

        if (hasSafeUrl) {
          managePrimaryLink.href = sub.manage_url;
          managePrimaryLink.textContent = 'Open ' + sub.name + ' Billing Page ↗';
          managePrimaryLink.classList.remove('hidden');
        } else {
          managePrimaryLink.href = '#';
          managePrimaryLink.classList.add('hidden');
        }

        if (sub.cancel_steps) {
          cancelStepsText.textContent = sub.cancel_steps;
          cancelStepsBox.classList.remove('hidden');
        } else {
          cancelStepsText.textContent = '';
          cancelStepsBox.classList.add('hidden');
        }

        toggleFallbackEmailBtn.setAttribute('aria-expanded', String(selfServeFallbackOpen));
        draftContainer.classList.toggle('hidden', !selfServeFallbackOpen);
        draftContainer.classList.toggle('as-fallback', selfServeFallbackOpen);

        if (selfServeFallbackOpen) {
          populateDraftFields(sub, 'cancel', 'email');
        }
        return;
      }

      // Contact / negotiable mode
      const resolvedAction =
        activeModalAction === 'negotiate' && sub.price_hike && sub.previous_amount !== null
          ? 'negotiate'
          : 'cancel';
      activeModalAction = resolvedAction;

      modalKicker.textContent = 'Instant Action Draft';
      modalTitle.textContent =
        resolvedAction === 'negotiate'
          ? 'Negotiate ' + sub.name + ' Rate'
          : 'Cancel ' + sub.name;

      selfServePanel.classList.add('hidden');
      draftContainer.classList.remove('hidden');
      draftContainer.classList.remove('as-fallback');

      if (sub.price_hike && sub.previous_amount !== null) {
        modalTabs.classList.remove('hidden');
        updateTabStyles(resolvedAction);
      } else {
        modalTabs.classList.add('hidden');
      }

      formatTabs.classList.remove('hidden');
      updateFormatTabStyles(activeModalFormat);
      populateDraftFields(sub, resolvedAction, activeModalFormat);

      if (hasSafeUrl) {
        contactAccountLink.href = sub.manage_url;
        contactAccountLink.textContent = 'Open ' + sub.name + ' Account ↗';
        contactAccountWrap.classList.remove('hidden');
      } else {
        contactAccountLink.href = '#';
        contactAccountWrap.classList.add('hidden');
      }
    }

    function openActionModal(subId, initialAction) {
      const sub = allSubscriptions.find((s) => s.id === subId);
      if (!sub) return;

      activeSubId = subId;
      activeModalAction = initialAction === 'negotiate' ? 'negotiate' : 'cancel';
      activeModalFormat = 'email';
      selfServeFallbackOpen = false;

      emailModal.classList.remove('hidden');
      renderModalState();
    }

    emailSubject.addEventListener('input', updateMailtoLink);
    emailBody.addEventListener('input', updateMailtoLink);

    toggleFallbackEmailBtn.addEventListener('click', () => {
      selfServeFallbackOpen = !selfServeFallbackOpen;
      renderModalState();
    });

    tabNegotiate.addEventListener('click', () => {
      if (activeSubId !== null && activeModalAction !== 'negotiate') {
        activeModalAction = 'negotiate';
        renderModalState();
      }
    });

    tabCancel.addEventListener('click', () => {
      if (activeSubId !== null && activeModalAction !== 'cancel') {
        activeModalAction = 'cancel';
        renderModalState();
      }
    });

    formatEmailBtn.addEventListener('click', () => {
      if (activeSubId !== null && activeModalFormat !== 'email') {
        activeModalFormat = 'email';
        renderModalState();
      }
    });

    formatChatBtn.addEventListener('click', () => {
      if (activeSubId !== null && activeModalFormat !== 'chat') {
        activeModalFormat = 'chat';
        renderModalState();
      }
    });

    copyEmailBtn.addEventListener('click', async () => {
      const sub = allSubscriptions.find((s) => s.id === activeSubId);
      const isChatMode = sub && sub.action_mode !== 'self_serve' && activeModalFormat === 'chat';
      const defaultLabel = isChatMode ? 'Copy Script' : 'Copy Email';
      const fullText = isChatMode
        ? emailBody.value
        : 'Subject: ' + emailSubject.value + '\n\n' + emailBody.value;

      const copied = await copyToClipboard(fullText);
      copyEmailBtn.textContent = copied ? '✓ Copied to Clipboard' : 'Copy Failed';
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyEmailBtn.textContent = defaultLabel;
      }, 2000);
    });

    function closeModal() {
      emailModal.classList.add('hidden');
    }

    closeModalBtn.addEventListener('click', closeModal);

    emailModal.addEventListener('click', (e) => {
      if (e.target === emailModal) closeModal();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !emailModal.classList.contains('hidden')) {
        closeModal();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
