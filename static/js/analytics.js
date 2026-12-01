(function () {
  "use strict";

  const CONTRACT_VERSION = "main-analytics/v3";
  const charts = [];
  let requestNumber = 0;
  let lastData = null;
  const t = (key, values) => I18N.t(`analytics_${key}`, values);
  const number = (value) => Number(value).toLocaleString(I18N.lang === "fa" ? "fa-IR" : "en");
  const feedbackLabelKeys = { Helpful: "vote_helpful", Unhelpful: "vote_unhelpful", "No feedback": "vote_none" };
  const queryStateLabels = { completed: "state_completed", pending: "state_pending", failed: "state_failed" };
  const chartLabel = (label, labels) => Object.hasOwn(labels, label) ? t(labels[label]) : label;
  const weekdayLabel = (value) => {
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const index = days.indexOf(value);
    return index < 0 || I18N.lang !== "fa" ? value :
      new Intl.DateTimeFormat("fa-IR", { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2026, 0, 5 + index));
  };
  const $ = (id) => document.getElementById(id);
  const message = (id, value) => { if ($(id)) $(id).textContent = value; };
  const theme = () => document.body.classList.contains("light-mode")
    ? { text: "#525c53", grid: "rgba(27,101,75,.14)", low: "#e9eee7", high: "#1b654b", main: "#1b654b", secondary: "#826c43", muted: "#b8c4b4", negative: "#a85349" }
    : { text: "#b3b2a8", grid: "rgba(179,178,168,.16)", low: "#202922", high: "#91d4af", main: "#91d4af", secondary: "#d8c39e", muted: "#536358", negative: "#dd9187" };

  function clearCharts() {
    charts.splice(0).forEach((chart) => chart.destroy());
    document.querySelectorAll(".chart-message").forEach((node) => node.remove());
    document.querySelectorAll(".chart-card canvas").forEach((canvas) => { canvas.hidden = false; });
  }

  function panelMessage(id, text, kind) {
    const canvas = $(id);
    if (!canvas) return;
    canvas.hidden = true;
    const node = document.createElement("p");
    node.className = `chart-message chart-message--${kind}`;
    node.setAttribute("role", kind === "error" ? "alert" : "status");
    node.textContent = text;
    canvas.insertAdjacentElement("afterend", node);
  }

  function plot(id, type, labels, datasets, total, options = {}) {
    if (!total) return panelMessage(id, t("empty"), "empty");
    if (!window.Chart) {
      console.error("Analytics Chart.js unavailable for", id);
      return panelMessage(id, t("library_error"), "error");
    }
    const canvas = $(id);
    const colors = theme();
    const font = { family: I18N.lang === "fa" ? "Vazirmatn, system-ui, sans-serif" : "Inter, system-ui, sans-serif" };
    const cfg = {
      responsive: true, maintainAspectRatio: false, animation: false,
      indexAxis: options.horizontal ? "y" : "x",
      plugins: {
        legend: { display: datasets.length > 1 || type === "doughnut",
                  labels: { color: colors.text, font } },
        tooltip: { bodyFont: font, titleFont: font, callbacks: { label(context) {
          const count = options.horizontal ? context.parsed?.x : context.parsed?.y ?? context.parsed;
          const label = type === "doughnut" ? context.label : context.dataset.label;
          return `${label}: ${options.denominator ? t("tooltip_total",
            { count: number(count), total: number(options.denominator) }) : number(count)}`;
        } } },
      },
    };
    if (type !== "doughnut") cfg.scales = {
      x: { ticks: { color: colors.text, font }, grid: { color: colors.grid } },
      y: { beginAtZero: true, ticks: { color: colors.text, precision: 0, font }, grid: { color: colors.grid } },
    };
    try {
      charts.push(new Chart(canvas, { type, data: { labels, datasets }, options: cfg }));
    } catch (error) {
      console.error("Analytics chart construction failed", id, error?.name || "Error", error?.message || "unknown error");
      panelMessage(id, t("chart_error"), "error");
    }
  }

  function series(label, data, color, type) {
    return { label, data, borderColor: color, backgroundColor: color,
             borderRadius: type === "bar" ? 4 : undefined,
             tension: type === "line" ? 0.25 : undefined,
             fill: false };
  }

  function measuredCount(measured, total) {
    return t("measured", { measured: number(measured), total: number(total) });
  }

  function renderKPIs(k) {
    const row = $("kpiRow");
    row.replaceChildren();
    const hasDuration = k.avg_completion_seconds !== null;
    const items = [
      ["queries", "query_count", number(k.total_queries), t("selected")],
      ["users", "active_users", number(k.active_users), t("distinct_users")],
      ["duration", "avg_completion", hasDuration ? t("seconds", { count: number(k.avg_completion_seconds) }) : t("unavailable"),
       hasDuration ? measuredCount(k.completion_measured, k.completed_queries) : t("completed_missing")],
      ["feedback", "rated", number(k.rated_responses), t("queries_window", { count: number(k.total_queries) })],
      ["documents", "indexed", number(k.documents_indexed), t("global_count")],
    ];
    items.forEach(([iconName, key, value, detail]) => {
      const card = document.createElement("div");
      card.className = "kpi-card";
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.classList.add("kpi-card__icon");
      icon.setAttribute("aria-hidden", "true");
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", $("analyticsRoot").dataset.iconsUrl + "#" + iconName);
      icon.appendChild(use);
      card.appendChild(icon);
      for (const [cls, text] of [["kpi-card__label", t(key)], ["kpi-card__value", value], ["kpi-card__detail", detail]]) {
        const part = document.createElement("div");
        part.className = cls;
        part.textContent = text;
        card.appendChild(part);
      }
      row.appendChild(card);
    });
  }

  function hexRgb(hex) { return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); }
  function heatColor(value, maximum) {
    const colors = theme();
    const low = hexRgb(colors.low), high = hexRgb(colors.high), weight = value / maximum;
    return `rgb(${low.map((part, i) => Math.round(part + (high[i] - part) * weight)).join(",")})`;
  }

  function renderHeatmap(hm) {
    const root = $("heatmapContainer"), summary = $("heatmapSummary"), details = $("heatmapDetails");
    root.replaceChildren();
    summary.replaceChildren();
    details.hidden = !hm.total;
    message("heatmapMeta", t("heat_meta", { count: number(hm.total) }));
    if (!hm.total) {
      const empty = document.createElement("p");
      empty.className = "chart-message chart-message--empty";
      empty.textContent = t("empty");
      root.appendChild(empty);
      return;
    }
    const maximum = Math.max(1, ...hm.matrix.flat());
    const header = document.createElement("div");
    header.className = "hm-row hm-header";
    const corner = document.createElement("span");
    corner.className = "hm-label";
    corner.textContent = "UTC";
    header.appendChild(corner);
    hm.hours.forEach((hour, index) => {
      const cell = document.createElement("span");
      cell.className = "hm-cell hm-hour";
      cell.textContent = index % 3 === 0 ? hour.slice(0, 2) : "";
      header.appendChild(cell);
    });
    root.appendChild(header);
    hm.weekdays.forEach((weekday, rowIndex) => {
      const row = document.createElement("div");
      row.className = "hm-row";
      const label = document.createElement("span");
      label.className = "hm-label";
      label.textContent = `${weekdayLabel(weekday)} (${number(hm.weekday_totals[rowIndex])})`;
      row.appendChild(label);
      hm.matrix[rowIndex].forEach((count, hourIndex) => {
        const cell = document.createElement("span");
        cell.className = "hm-cell";
        cell.style.backgroundColor = heatColor(count, maximum);
        cell.title = t("heat_cell", { day: weekdayLabel(weekday), hour: hm.hours[hourIndex], count: number(count) });
        cell.setAttribute("aria-hidden", "true");
        row.appendChild(cell);
      });
      root.appendChild(row);
    });
    const table = document.createElement("table");
    table.className = "heatmap-table";
    const caption = document.createElement("caption");
    caption.textContent = t("heat_caption", { count: number(hm.total) });
    table.appendChild(caption);
    const head = document.createElement("tr");
    [t("weekday"), ...hm.hours, t("total")].forEach((value) => {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = value;
      head.appendChild(th);
    });
    table.appendChild(head);
    hm.weekdays.forEach((weekday, i) => {
      const row = document.createElement("tr"), th = document.createElement("th");
      th.scope = "row";
      th.textContent = weekdayLabel(weekday);
      row.appendChild(th);
      [...hm.matrix[i], hm.weekday_totals[i]].forEach((count) => {
        const td = document.createElement("td");
        td.textContent = number(count);
        row.appendChild(td);
      });
      table.appendChild(row);
    });
    summary.appendChild(table);
  }

  function renderData(d) {
    const k = d.kpis;
    const colors = theme();
    message("analyticsTimezone", t("utc_window", d.meta));
    renderKPIs(k);
    message("queriesDayMeta", t("query_meta", { count: number(k.total_queries) }));
    plot("chartQueriesDay", "line", d.queries_per_day.labels,
         [series(t("query_count"), d.queries_per_day.data, colors.main, "line")], k.total_queries);
    const feedback = d.feedback_outcomes;
    const feedbackMeta = t("feedback_meta", { rated: number(feedback.rated_responses), total: number(feedback.total_queries) });
    const otherVotes = t("feedback_other", { count: number(feedback.other_values) });
    message("feedbackMeta", feedback.other_values ? `${feedbackMeta} · ${otherVotes}` : feedbackMeta);
    plot("chartFeedback", "doughnut", feedback.labels.map(label => chartLabel(label, feedbackLabelKeys)),
         [series(t("query_count"), feedback.data, [colors.main, colors.negative, colors.muted], "doughnut")], feedback.total_queries,
         { denominator: feedback.total_queries });
    const depth = d.conversation_depth;
    message("depthMeta", t("depth_meta", { count: number(depth.sessions), unlinked: number(depth.queries_without_session) }));
    plot("chartDepth", "bar", depth.labels, [series(t("sessions"), depth.data, colors.secondary, "bar")], depth.sessions,
         { denominator: depth.sessions });
    const duration = d.completion_duration;
    const unavailable = t("duration_missing", { reason: duration.unavailable_reason ===
      "No completed queries with valid timestamps" ? t("completed_missing") : duration.unavailable_reason });
    message("durationMeta", duration.measured
      ? measuredCount(duration.measured, duration.completed) + " · " +
        t("duration_excluded", { count: number(duration.excluded_completed) })
      : unavailable);
    if (duration.measured) plot("chartDuration", "bar", duration.labels,
      [series(t("completed"), duration.data, colors.secondary, "bar")], duration.measured,
      { denominator: duration.measured });
    else panelMessage("chartDuration", unavailable, "unavailable");
    message("usersDayMeta", t("users_meta", { count: number(k.active_users) }));
    plot("chartUsersDay", "line", d.users_per_day.labels,
         [series(t("user_count"), d.users_per_day.data, colors.secondary, "line")], d.users_per_day.query_total);
    message("statesMeta", t("states_meta", { count: number(d.query_states.total) }));
    plot("chartStates", "bar", d.query_states.labels.map(label => chartLabel(label, queryStateLabels)),
         [series(t("query_count"), d.query_states.data, colors.main, "bar")], d.query_states.total,
         { denominator: d.query_states.total });
    const weekly = d.weekly_comparison;
    message("weeklyMeta", t("weekly_meta", { current: number(weekly.current_total), previous: number(weekly.previous_total) }));
    plot("chartWeekly", "line", weekly.labels.map(weekdayLabel),
         [series(t("current7"), weekly.current, colors.main, "line"),
          series(t("previous7"), weekly.previous, colors.secondary, "line")],
         weekly.current_total + weekly.previous_total);
    renderHeatmap(d.heatmap);
  }

  function showVersionMismatch(htmlVersion, apiVersion) {
    clearCharts();
    const root = $("analyticsRoot");
    root?.classList.add("contract-mismatch");
    let status = $("analyticsStatus");
    if (!status && root) {
      status = document.createElement("p");
      status.id = "analyticsStatus";
      status.className = "analytics-status";
      status.setAttribute("role", "alert");
      root.appendChild(status);
    }
    if (status) status.textContent =
      "Analytics version mismatch. Reload this page; if it persists, contact support.";
    console.error("Analytics contract mismatch", { html: htmlVersion, script: CONTRACT_VERSION, api: apiVersion });
  }

  function setExportEnabled(enabled) {
    for (const id of ["exportSnapshot", "exportCsv"]) if ($(id)) $(id).disabled = !enabled;
  }

  async function render() {
    $("analyticsStatus")?.removeAttribute("data-i18n");
    const thisRequest = ++requestNumber;
    lastData = null;
    setExportEnabled(false);
    const root = $("analyticsRoot");
    const htmlVersion = root?.dataset?.analyticsContract;
    if (htmlVersion !== CONTRACT_VERSION) {
      showVersionMismatch(htmlVersion, null);
      return;
    }
    root.classList.remove("contract-mismatch");
    clearCharts();
    $("kpiRow").replaceChildren();
    $("heatmapContainer").textContent = t("loading_chart");
    $("heatmapSummary").replaceChildren();
    $("heatmapDetails").hidden = true;
    message("analyticsTimezone", "");
    message("analyticsStatus", t("loading"));
    for (const id of ["chartQueriesDay", "chartFeedback", "chartDepth", "chartDuration", "chartUsersDay", "chartStates", "chartWeekly"])
      panelMessage(id, t("loading_chart"), "loading");
    try {
      const days = $("timeRange").value;
      const response = await fetch(`/api/analytics?days=${days}`, { credentials: "same-origin" });
      if (!response.ok) throw new Error("analytics request failed");
      const data = await response.json();
      if (thisRequest !== requestNumber) return;
      if (data.meta?.contract_version !== CONTRACT_VERSION) {
        showVersionMismatch(htmlVersion, data.meta?.contract_version);
        return;
      }
      clearCharts();
      renderData(data);
      lastData = data;
      setExportEnabled(true);
      message("analyticsStatus", t("loaded", { days }));
    } catch (error) {
      if (thisRequest !== requestNumber) return;
      console.error("Analytics load/render failed", error?.name || "Error", error?.message || "unknown error");
      clearCharts();
      $("kpiRow").replaceChildren();
      message("analyticsTimezone", "");
      message("analyticsStatus", t("load_error"));
      for (const id of ["chartQueriesDay", "chartFeedback", "chartDepth", "chartDuration", "chartUsersDay", "chartStates", "chartWeekly"])
        panelMessage(id, t("data_error"), "error");
      $("heatmapContainer").textContent = t("data_error");
      $("heatmapSummary").replaceChildren();
      $("heatmapDetails").hidden = true;
    }
  }

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const exportName = (d) => `ragbot-analytics-${d.meta.days}d-${String(d.meta.end).slice(0, 10)}`;

  function csvCell(value) {
    if (value === null || value === undefined) return "";
    let text = String(value);
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function analyticsCsv(d) {
    const rows = [["section", "label", "series", "value"]];
    for (const key of ["days", "timezone", "start", "end", "contract_version"]) rows.push(["meta", key, "", d.meta[key]]);
    for (const [key, value] of Object.entries(d.kpis)) rows.push(["kpis", key, "", value]);
    for (const [section, name] of [["queries_per_day", "Queries"], ["users_per_day", "Users"],
      ["feedback_outcomes", "Queries"], ["conversation_depth", "Sessions"],
      ["completion_duration", "Completed queries"], ["query_states", "Queries"]])
      d[section].labels.forEach((label, i) => rows.push([section, label, name, d[section].data[i]]));
    const weekly = d.weekly_comparison;
    weekly.labels.forEach((label, i) => {
      rows.push(["weekly_comparison", label, "Current 7 days", weekly.current[i]]);
      rows.push(["weekly_comparison", label, "Previous 7 days", weekly.previous[i]]);
    });
    const hm = d.heatmap;
    hm.weekdays.forEach((weekday, day) => hm.hours.forEach((hour, h) =>
      rows.push(["heatmap", weekday, hour, hm.matrix[day][h]])));
    return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }

  function analyticsSnapshot() {
    const rules = [];
    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        for (const rule of Array.from(sheet.cssRules)) if (!/^@font-face/i.test(rule.cssText)) rules.push(rule.cssText);
      } catch (_error) { /* unreadable sheet: skip it */ }
    }
    const clone = $("analyticsRoot").cloneNode(true);
    clone.querySelectorAll("canvas").forEach((canvas) => {
      const live = $(canvas.id);
      if (canvas.hidden || !live || live.hidden) return canvas.remove();
      const img = document.createElement("img");
      img.setAttribute("alt", canvas.parentElement?.querySelector(".chart-card__title")?.textContent.trim() || canvas.id);
      img.setAttribute("src", live.toDataURL("image/png"));
      canvas.replaceWith(img);
    });
    clone.querySelectorAll("svg").forEach((svg) => svg.remove());
    clone.querySelectorAll("#heatmapDetails").forEach((node) => node.setAttribute("open", ""));
    for (const selector of [".analytics-toolbar", ".analytics-heading", "#analyticsStatus"]) {
      clone.querySelectorAll(selector).forEach((node) => node.remove());
    }
    const title = escapeHtml(t("export_title", { days: lastData.meta.days }));
    return `<!DOCTYPE html>
<html class="workspace-page" lang="${I18N.lang}" dir="ltr" data-theme="${document.body.classList.contains("light-mode") ? "light" : "dark"}"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<style>${rules.join("\n")}
html, body { height: auto !important; overflow: visible !important; }
.analytics-page { height: auto !important; overflow: visible !important; }
.chart-card img { display: block; width: 100%; height: auto; }
.snapshot-header { padding: 20px 24px 0; }
@media print { .chart-card, .kpi-card { break-inside: avoid; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style></head>
<body class="${escapeHtml(document.body.className || "")}">
<header class="snapshot-header"><h1>${title}</h1><p>${escapeHtml(t("export_note", { date: new Date().toISOString() }))}</p></header>
${clone.outerHTML}
</body></html>
`;
  }

  function download(text, type, name) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function exportFile(kind, build, type, extension) {
    const data = lastData;
    if (!data) return;
    try {
      download(build(data), type, `${exportName(data)}.${extension}`);
      message("analyticsStatus", t("exported", { kind, days: data.meta.days }));
    } catch (error) {
      message("analyticsStatus", t("export_error"));
      console.error("Analytics export failed", error?.name || "Error");
    }
  }
  function exportCsv() { exportFile("CSV", analyticsCsv, "text/csv;charset=utf-8", "csv"); }
  function exportSnapshot() { exportFile(t("export_kind_snapshot"), analyticsSnapshot, "text/html;charset=utf-8", "html"); }

  function init() {
    render();
    window.addEventListener?.('workspace-themechange', () => {
      if (lastData) {
        clearCharts();
        renderData(lastData);
      }
    });
    window.addEventListener?.('languagechange', () => {
      if (lastData) {
        clearCharts();
        renderData(lastData);
        const days = lastData.meta.days;
        message("analyticsStatus", t("loaded", { days }));
      }
    });
    $("refreshAnalytics")?.addEventListener("click", render);
    $("exportSnapshot")?.addEventListener("click", exportSnapshot);
    $("exportCsv")?.addEventListener("click", exportCsv);
    $("timeRange")?.addEventListener("change", render);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
  window._analyticsDashboard = { reload: render, contractVersion: CONTRACT_VERSION,
                                 exportCsv, exportSnapshot, analyticsCsv, analyticsSnapshot };
})();
