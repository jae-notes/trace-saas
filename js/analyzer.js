(function (globalScope) {
  'use strict';

  const MS_PER_DAY = 86400000;

  // FX / tax jitter thresholds: ignore changes that are BOTH under $0.50 AND under 2%
  const JITTER_ABS_THRESHOLD = 0.50;
  const JITTER_PCT_THRESHOLD = 0.02;

  const CADENCE_SPECS = [
    { name: 'Weekly', target: 7, minMedian: 6, maxMedian: 8, minGap: 5, maxGap: 9, annualFactor: 52 },
    { name: 'Bi-weekly', target: 14, minMedian: 12, maxMedian: 16, minGap: 11, maxGap: 17, annualFactor: 26 },
    { name: 'Monthly', target: 30.4375, minMedian: 26, maxMedian: 35, minGap: 25, maxGap: 36, annualFactor: 12, allowDoubleGap: true },
    { name: 'Quarterly', target: 91.25, minMedian: 82, maxMedian: 100, minGap: 78, maxGap: 105, annualFactor: 4 },
    { name: 'Annual', target: 365.25, minMedian: 350, maxMedian: 380, minGap: 345, maxGap: 385, annualFactor: 1 }
  ];

  function getDeps() {
    if (typeof module !== 'undefined' && module.exports) {
      return {
        CsvParser: require('./csv-parser.js'),
        Classifier: require('./classifier.js')
      };
    }
    return {
      CsvParser: globalScope.Trace.CsvParser,
      Classifier: globalScope.Trace.Classifier
    };
  }

  function round2(num) {
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function median(nums) {
    if (!nums.length) return 0;
    const sorted = nums.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  }

  function isWithinJitter(a, b) {
    const diff = Math.abs(a - b);
    const base = Math.max(Math.min(a, b), 0.01);
    const pct = diff / base;
    return diff < JITTER_ABS_THRESHOLD && pct < JITTER_PCT_THRESHOLD;
  }

  function isMaterialIncrease(prev, curr) {
    const diff = curr - prev;
    if (diff <= 0) return false;
    const pct = prev > 0 ? diff / prev : 1;
    // Ignore minor FX/tax jitter (under $0.50 AND under 2%)
    return !(diff < JITTER_ABS_THRESHOLD && pct < JITTER_PCT_THRESHOLD);
  }

  function computeAmountCv(items) {
    if (items.length < 2) return 0;
    const amounts = items.map((x) => x.amount);
    const mean = amounts.reduce((s, v) => s + v, 0) / amounts.length;
    if (mean <= 0) return 0;
    const variance = amounts.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / amounts.length;
    return Math.sqrt(variance) / mean;
  }

  /**
   * Check whether amounts fall into 1 or 2 clean stable price tiers (e.g., before and after a price hike).
   */
  function hasCleanPriceTiers(items) {
    const tiers = [];
    for (let i = 0; i < items.length; i++) {
      const amt = items[i].amount;
      let matched = false;
      for (let t = 0; t < tiers.length; t++) {
        if (isWithinJitter(amt, tiers[t])) {
          matched = true;
          break;
        }
      }
      if (!matched) tiers.push(amt);
      if (tiers.length > 2) return false;
    }
    return true;
  }

  /**
   * Deduplicate overlapping transactions across multiple uploaded CSV files
   * using canonical ISO dates, normalized merchant keys, and rounded amounts.
   * Uses multiset counting so genuine same-day duplicate charges within a single
   * statement are preserved while overlaps across statements are removed.
   */
  function deduplicateAcrossFiles(fileTransactionLists, Classifier) {
    const allTxns = [];
    const maxCountSeen = new Map();

    for (let f = 0; f < fileTransactionLists.length; f++) {
      const txns = fileTransactionLists[f];
      const fileCounts = new Map();

      for (let i = 0; i < txns.length; i++) {
        const t = txns[i];
        const normKey = Classifier.normalizeMerchantKey(t.merchant);
        const dedupKey = t.date + '|' + normKey + '|' + t.amount.toFixed(2);
        const countInFile = (fileCounts.get(dedupKey) || 0) + 1;
        fileCounts.set(dedupKey, countInFile);

        const prevMax = maxCountSeen.get(dedupKey) || 0;
        if (countInFile > prevMax) {
          allTxns.push({
            date: t.date,
            timestamp: t.timestamp,
            merchant: t.merchant,
            normalizedKey: normKey,
            amount: t.amount,
            sourceFile: t.sourceFile || ''
          });
        }
      }

      fileCounts.forEach((cnt, key) => {
        if (cnt > (maxCountSeen.get(key) || 0)) {
          maxCountSeen.set(key, cnt);
        }
      });
    }

    return allTxns;
  }

  /**
   * Separate umbrella-merchant transactions (e.g., APPLE.COM/BILL, GOOGLE *SERVICES, AMZN)
   * into distinct price-tier clusters so unrelated subscriptions (like $3.99 iCloud and
   * $12.99 Apple TV+) are analyzed independently instead of creating false price hikes.
   */
  function clusterUmbrellaTransactions(sortedItems) {
    const clusters = [];

    for (let i = 0; i < sortedItems.length; i++) {
      const tx = sortedItems[i];
      let bestIdx = -1;
      let bestScore = Infinity;

      // Pass 1: Look for an existing cluster with a near-exact amount match
      for (let c = 0; c < clusters.length; c++) {
        const cluster = clusters[c];
        const last = cluster[cluster.length - 1];
        const gapDays = Math.round((tx.timestamp - last.timestamp) / MS_PER_DAY);
        if (gapDays < 5) continue;

        const diff = Math.abs(tx.amount - last.amount);
        const pct = diff / Math.max(Math.min(tx.amount, last.amount), 0.01);

        if (diff <= 0.50 || pct <= 0.04) {
          if (diff < bestScore) {
            bestScore = diff;
            bestIdx = c;
          }
        }
      }

      // Pass 2: Allow joining an existing cluster as a realistic subscription price step
      // ONLY if the gap fits a recurring cycle and the price ratio is plausible (0.70x..1.50x)
      if (bestIdx === -1) {
        for (let c = 0; c < clusters.length; c++) {
          const cluster = clusters[c];
          const last = cluster[cluster.length - 1];
          const gapDays = Math.round((tx.timestamp - last.timestamp) / MS_PER_DAY);
          const fitsCycle =
            (gapDays >= 12 && gapDays <= 16) ||
            (gapDays >= 26 && gapDays <= 35) ||
            (gapDays >= 84 && gapDays <= 98) ||
            (gapDays >= 350 && gapDays <= 380);

          if (!fitsCycle) continue;

          // Ensure no future transaction in this umbrella matches the old price on the same cycle
          const oldPriceContinues = sortedItems.slice(i + 1).some((later) => {
            const laterGap = Math.round((later.timestamp - last.timestamp) / MS_PER_DAY);
            return laterGap >= 20 && laterGap <= 45 && isWithinJitter(later.amount, last.amount);
          });
          if (oldPriceContinues) continue;

          const ratio = tx.amount / Math.max(last.amount, 0.01);
          if (ratio >= 0.70 && ratio <= 1.50) {
            const pctDiff = Math.abs(1 - ratio);
            if (pctDiff < bestScore) {
              bestScore = pctDiff;
              bestIdx = c;
            }
          }
        }
      }

      if (bestIdx !== -1) {
        clusters[bestIdx].push(tx);
      } else {
        clusters.push([tx]);
      }
    }

    return clusters;
  }

  /**
   * Detect true recurring billing cadence from chronologically sorted transactions.
   * Returns { frequency, annualFactor, cadenceScore, medianGap } or null if irregular.
   */
  function detectCadence(sortedItems, isKnownSubscription) {
    if (sortedItems.length < 2) return null;

    const gaps = [];
    for (let i = 1; i < sortedItems.length; i++) {
      const days = Math.round((sortedItems[i].timestamp - sortedItems[i - 1].timestamp) / MS_PER_DAY);
      gaps.push(days);
    }

    // Reject if a high share of transactions happen within 0-3 days of each other (bursty retail)
    const burstGaps = gaps.filter((g) => g <= 3).length;
    if (burstGaps / gaps.length > 0.25) return null;

    const positiveGaps = gaps.filter((g) => g > 0);
    if (!positiveGaps.length) return null;

    const med = median(positiveGaps);

    for (let s = 0; s < CADENCE_SPECS.length; s++) {
      const spec = CADENCE_SPECS[s];
      if (med < spec.minMedian || med > spec.maxMedian) continue;

      // Weekly requires at least 3 charges (or a known subscription) so 2 random visits 7 days apart don't false-trigger
      if (spec.name === 'Weekly' && sortedItems.length < 3 && !isKnownSubscription) {
        return null;
      }

      let matching = 0;
      for (let i = 0; i < gaps.length; i++) {
        const g = gaps[i];
        const inPrimary = g >= spec.minGap && g <= spec.maxGap;
        const inDouble = spec.allowDoubleGap && gaps.length >= 2 && g >= 56 && g <= 66;
        if (inPrimary || inDouble) matching++;
      }

      const cadenceScore = matching / gaps.length;
      const requiredScore = gaps.length === 1 ? 1.0 : 0.70;
      if (cadenceScore >= requiredScore) {
        return {
          frequency: spec.name,
          annualFactor: spec.annualFactor,
          cadenceScore,
          medianGap: med
        };
      }
    }

    return null;
  }

  /**
   * Detect sustained price hikes while ignoring:
   * - Minor FX/tax jitter (< $0.50 AND < 2%)
   * - Temporary discount rebounds (e.g., $20 -> $10 -> $20)
   * - One-off spikes that reverted back down ($15 -> $25 -> $15)
   */
  function detectPriceHike(sortedItems, formatDisplayDate, isVariableBill) {
    if (sortedItems.length < 2) {
      return { priceHike: false, previousAmount: null, hikeDate: null, hikeIsoDate: null, hikeIndex: null };
    }

    const lastIdx = sortedItems.length - 1;
    const currentAmt = sortedItems[lastIdx].amount;

    // Walk backward to find when the current price tier started (grouping consecutive charges within jitter of currentAmt)
    let tierStartIdx = lastIdx;
    while (tierStartIdx > 0 && isWithinJitter(sortedItems[tierStartIdx - 1].amount, currentAmt)) {
      tierStartIdx--;
    }

    // All charges are within jitter of each other -> no price hike
    if (tierStartIdx === 0) {
      return { priceHike: false, previousAmount: null, hikeDate: null, hikeIsoDate: null, hikeIndex: null };
    }

    const priorItems = sortedItems.slice(0, tierStartIdx);
    const priorAmounts = priorItems.map((x) => x.amount);
    const maxPrior = Math.max.apply(null, priorAmounts);

    // If the user already paid at or near (or above) currentAmt before a dip,
    // this is a rebound from a temporary discount (e.g. $20 -> $10 -> $20), NOT a price hike.
    if (!isMaterialIncrease(maxPrior, currentAmt)) {
      return { priceHike: false, previousAmount: null, hikeDate: null, hikeIsoDate: null, hikeIndex: null };
    }

    // For variable bills (e.g. electric utility / telecom with usage charges), require the new tier
    // to be meaningfully sustained (at least 2 consecutive higher bills or a clean low-variance prior baseline)
    if (isVariableBill) {
      const priorCv = computeAmountCv(priorItems);
      const currentTierLen = sortedItems.length - tierStartIdx;
      if (priorCv > 0.15 && currentTierLen < 2) {
        return { priceHike: false, previousAmount: null, hikeDate: null, hikeIsoDate: null, hikeIndex: null };
      }
    }

    // Determine the established previous rate before the hike:
    // Use the highest regular prior amount (so $20 -> $10 -> $25 compares against $20, not the $10 promo)
    const immediatePrev = sortedItems[tierStartIdx - 1].amount;
    const previousAmount =
      isMaterialIncrease(immediatePrev, maxPrior) ? maxPrior : immediatePrev;

    if (!isMaterialIncrease(previousAmount, currentAmt)) {
      return { priceHike: false, previousAmount: null, hikeDate: null, hikeIsoDate: null, hikeIndex: null };
    }

    const hikeIsoDate = sortedItems[tierStartIdx].date;
    return {
      priceHike: true,
      previousAmount: round2(previousAmount),
      hikeDate: formatDisplayDate(hikeIsoDate),
      hikeIsoDate,
      hikeIndex: tierStartIdx
    };
  }

  /**
   * Analyze one or more uploaded CSV files (each as { name, text }).
   * Returns dashboard totals and detected subscriptions with full chronological charge history.
   */
  function analyzeStatements(csvFiles) {
    const { CsvParser, Classifier } = getDeps();

    if (!Array.isArray(csvFiles) || csvFiles.length === 0) {
      return {
        subscriptions: [],
        total_monthly: 0,
        total_annual: 0,
        hike_count: 0,
        extra_annual_hikes: 0,
        stats: {
          files_processed: 0,
          raw_transactions: 0,
          transactions_parsed: 0,
          duplicates_removed: 0,
          empty_files: []
        }
      };
    }

    // 1. Parse each CSV file into expense transactions
    let rawTransactions = 0;
    const emptyFiles = [];
    const perFileTxns = csvFiles.map((file) => {
      const fileName = file.name || 'Unnamed CSV';
      const txns = CsvParser.parseTransactions(file.text || '', fileName);
      rawTransactions += txns.length;
      if (txns.length === 0) emptyFiles.push(fileName);
      return txns;
    });

    // 2. Deduplicate overlapping transactions across files using canonical ISO dates
    const allTxns = deduplicateAcrossFiles(perFileTxns, Classifier);
    const duplicatesRemoved = Math.max(0, rawTransactions - allTxns.length);

    // 3. Group by normalized merchant key
    const grouped = new Map();
    for (let i = 0; i < allTxns.length; i++) {
      const t = allTxns[i];
      if (!grouped.has(t.normalizedKey)) grouped.set(t.normalizedKey, []);
      grouped.get(t.normalizedKey).push(t);
    }

    const subscriptions = [];
    let totalMonthly = 0;
    let totalAnnual = 0;
    let extraAnnualHikes = 0;
    let hikeCount = 0;
    let nextSubId = 1;

    // 4. Evaluate each merchant group (and price-tier clusters for umbrella merchants)
    grouped.forEach((items, normalizedKey) => {
      if (items.length < 2) return;

      // Chronological sort using real UTC timestamps
      const sorted = items.slice().sort((a, b) => a.timestamp - b.timestamp);

      const clusters = Classifier.isUmbrellaMerchant(normalizedKey)
        ? clusterUmbrellaTransactions(sorted)
        : [sorted];

      for (let c = 0; c < clusters.length; c++) {
        const clusterItems = clusters[c];
        if (clusterItems.length < 2) continue;

        const latestItem = clusterItems[clusterItems.length - 1];
        const knownSub = Classifier.matchKnownSubscription(latestItem.merchant + ' ' + normalizedKey);
        const cadence = detectCadence(clusterItems, Boolean(knownSub));
        if (!cadence) continue;

        const amountCv = computeAmountCv(clusterItems);
        const stableTiers = hasCleanPriceTiers(clusterItems);

        const classification = Classifier.classifyCandidate({
          rawName: latestItem.merchant,
          normalizedKey,
          chargeCount: clusterItems.length,
          cadenceScore: cadence.cadenceScore,
          amountCv,
          hasStableTiers: stableTiers
        });

        if (!classification.isSubscription) continue;

        const hike = detectPriceHike(
          clusterItems,
          CsvParser.formatDisplayDate,
          classification.variableBill
        );

        const currentAmount = round2(latestItem.amount);
        const annualEq = currentAmount * cadence.annualFactor;
        const monthlyEq = annualEq / 12;
        const prevAnnual = hike.priceHike && hike.previousAmount !== null
          ? hike.previousAmount * cadence.annualFactor
          : annualEq;
        const extraAnnualHike = hike.priceHike ? Math.max(0, annualEq - prevAnnual) : 0;

        totalMonthly += monthlyEq;
        totalAnnual += annualEq;

        if (hike.priceHike) {
          hikeCount++;
          extraAnnualHikes += extraAnnualHike;
        }

        const history = clusterItems.map((tx) => ({
          date: tx.date,
          display_date: CsvParser.formatDisplayDate(tx.date),
          amount: round2(tx.amount),
          raw_merchant: tx.merchant,
          source_file: tx.sourceFile
        }));

        subscriptions.push({
          id: 'sub-' + (nextSubId++),
          name: classification.cleanName,
          raw_name: latestItem.merchant,
          normalized_key: normalizedKey,
          category: classification.category,
          action_mode: classification.actionMode || 'contact',
          manage_url: classification.manageUrl || null,
          cancel_steps: classification.cancelSteps || null,
          current_amount: currentAmount,
          previous_amount: hike.previousAmount,
          price_hike: hike.priceHike,
          hike_date: hike.hikeDate,
          hike_iso_date: hike.hikeIsoDate,
          hike_index: hike.hikeIndex,
          extra_annual_hike: round2(extraAnnualHike),
          last_billed: CsvParser.formatDisplayDate(latestItem.date),
          last_billed_iso: latestItem.date,
          frequency: cadence.frequency,
          monthly_equivalent: round2(monthlyEq),
          annual_equivalent: round2(annualEq),
          charge_count: history.length,
          history
        });
      }
    });

    subscriptions.sort((a, b) => b.monthly_equivalent - a.monthly_equivalent);

    return {
      subscriptions,
      total_monthly: round2(totalMonthly),
      total_annual: round2(totalAnnual),
      hike_count: hikeCount,
      extra_annual_hikes: round2(extraAnnualHikes),
      stats: {
        files_processed: csvFiles.length,
        raw_transactions: rawTransactions,
        transactions_parsed: allTxns.length,
        duplicates_removed: duplicatesRemoved,
        empty_files: emptyFiles
      }
    };
  }

  const Analyzer = {
    analyzeStatements,
    clusterUmbrellaTransactions,
    detectCadence,
    detectPriceHike,
    isMaterialIncrease,
    isWithinJitter
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Analyzer;
  }
  globalScope.Trace = globalScope.Trace || {};
  globalScope.Trace.Analyzer = Analyzer;
})(typeof window !== 'undefined' ? window : globalThis);
