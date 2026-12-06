// compare.js - Enhanced multi-trader comparison with daily equity sampling & interactive metrics

let multiChartInstance = null;
const PALETTE = ["#f5c518", "#38bdf8", "#10b981", "#ff79c6", "#bd93f9", "#ffb86c"];

document.addEventListener("DOMContentLoaded", () => {
  const btnRun = document.getElementById("btnRunCompare");
  const startInput = document.getElementById("compStartDate");
  const endInput = document.getElementById("compEndDate");
  const principalInput = document.getElementById("compPrincipal");

  if (btnRun) btnRun.addEventListener("click", runComparison);

  // Auto-run when inputs change
  if (startInput) startInput.addEventListener("change", runComparison);
  if (endInput) endInput.addEventListener("change", runComparison);
  if (principalInput) principalInput.addEventListener("change", runComparison);

  // Auto-align dates to selected chips on initial load
  autoAlignDatesToSelected();

  // Initial comparison run
  runComparison();
});

window.toggleTraderChip = function(elem) {
  const activeChips = document.querySelectorAll(".trader-chip.active");
  const isCurrentlyActive = elem.classList.contains("active");

  if (!isCurrentlyActive && activeChips.length >= 3) {
    alert("You can select up to 3 traders simultaneously for head-to-head comparison.");
    return;
  }

  elem.classList.toggle("active");
  const remaining = document.querySelectorAll(".trader-chip.active");
  if (remaining.length === 0) {
    elem.classList.add("active");
    alert("Please keep at least 1 trader selected.");
    return;
  }

  autoAlignDatesToSelected();
  runComparison();
};

// Automatically adjust the common start date based on selected traders
function autoAlignDatesToSelected() {
  const activeChips = Array.from(document.querySelectorAll(".trader-chip.active"));
  if (!activeChips.length) return;

  const startDates = activeChips.map(c => c.getAttribute("data-start")).filter(Boolean);
  if (!startDates.length) return;

  // Find the earliest start date among selected traders
  startDates.sort();
  const earliest = startDates[0];

  const startInput = document.getElementById("compStartDate");
  if (startInput && !startInput.dataset.userEdited) {
    startInput.value = earliest;
  }
}

async function runComparison() {
  const activeChips = Array.from(document.querySelectorAll(".trader-chip.active"));
  const traderIds = activeChips.map(c => c.getAttribute("data-id"));
  const startInput = document.getElementById("compStartDate");
  const endInput = document.getElementById("compEndDate");
  const principalInput = document.getElementById("compPrincipal");

  if (!startInput || !endInput || !principalInput) return;

  const startDate = startInput.value || "2024-01-01";
  const endDate = endInput.value || "2026-01-01";
  const principal = parseFloat(principalInput.value) || 100000;

  const timelineLabel = document.getElementById("compareTimelineLabel");
  if (timelineLabel) timelineLabel.textContent = `${startDate} → ${endDate}`;

  try {
    const res = await fetch("/api/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trader_ids: traderIds,
        start_date: startDate,
        end_date: endDate,
        principal: principal
      })
    });

    const data = await res.json();
    if (!data.comparisons || !data.comparisons.length) {
      console.warn("No comparison data returned.");
      return;
    }

    renderMultiChart(data.comparisons, principal, startDate, endDate);
    renderComparisonTable(data.comparisons);
  } catch (err) {
    console.error("Comparison run failed:", err);
  }
}

// Render multi-series equity chart sampled by clean daily closes
function renderMultiChart(comparisons, startingCapital, startDateStr, endDateStr) {
  const ctx = document.getElementById("multiTraderChart");
  if (!ctx) return;

  if (multiChartInstance) multiChartInstance.destroy();

  // Generate continuous list of dates (YYYY-MM-DD) between startDate and endDate
  const dateList = [];
  let curr = new Date(startDateStr);
  const end = new Date(endDateStr);
  
  // Guard against invalid date order
  if (curr > end) {
    curr = new Date(endDateStr);
  }

  while (curr <= end) {
    dateList.push(curr.toISOString().split("T")[0]);
    curr.setDate(curr.getDate() + 1);
  }

  // Build daily equity series for each trader
  const datasets = comparisons.map((comp, idx) => {
    const sim = comp.simulation;
    const trades = sim.equity_curve || [];

    // Map each trade's date to final capital on that day
    const dayCapitalMap = new Map();
    trades.forEach(pt => {
      const day = pt.t.split(" ")[0];
      dayCapitalMap.set(day, pt.capital);
    });

    // Sample daily equity (carry forward previous day capital)
    let lastCapital = startingCapital;
    let hasStartedTrading = false;

    const dailyValues = dateList.map(day => {
      if (dayCapitalMap.has(day)) {
        lastCapital = dayCapitalMap.get(day);
        hasStartedTrading = true;
      }
      return hasStartedTrading ? lastCapital : startingCapital;
    });

    const color = PALETTE[idx % PALETTE.length];

    return {
      label: comp.name,
      data: dailyValues,
      borderColor: color,
      backgroundColor: "transparent",
      tension: 0.15,
      borderWidth: 2.5,
      pointRadius: 0,
      pointHoverRadius: 6,
      pointHoverBackgroundColor: color,
      pointHoverBorderColor: "#ffffff"
    };
  });

  multiChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: dateList,
      datasets: datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false
      },
      plugins: {
        legend: {
          display: true,
          position: "top",
          labels: { color: "#f8fafc", font: { weight: "bold", size: 12 } }
        },
        tooltip: {
          backgroundColor: "#161b22",
          titleColor: "#f5c518",
          bodyColor: "#f8fafc",
          borderColor: "rgba(255,255,255,0.12)",
          borderWidth: 1,
          callbacks: {
            label: function(context) {
              const cap = context.parsed.y;
              const retPct = ((cap - startingCapital) / startingCapital) * 100;
              return `${context.dataset.label}: ₹${cap.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (${retPct >= 0 ? '+' : ''}${retPct.toFixed(1)}%)`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#64748b", font: { size: 10 }, maxTicksLimit: 10 }
        },
        y: {
          grid: { color: "rgba(255,255,255,0.05)" },
          ticks: {
            color: "#64748b",
            font: { size: 10 },
            callback: function(val) {
              return "₹" + (val / 1000).toFixed(0) + "k";
            }
          }
        }
      }
    }
  });
}

function renderComparisonTable(comparisons) {
  const thead = document.getElementById("compareTableHeader");
  const tbody = document.getElementById("compareTableBody");
  if (!thead || !tbody) return;

  // Header row
  let headerHtml = `<th>Performance Metric</th>`;
  comparisons.forEach(c => {
    headerHtml += `<th style="color: #f5c518; font-size: 0.95rem;">${c.name}</th>`;
  });
  thead.innerHTML = headerHtml;

  // Metrics list
  const metrics = [
    { label: "Starting Capital", key: "starting_capital", format: v => "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2 }) },
    { label: "Final Portfolio Value", key: "final_capital", format: v => "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2 }) },
    { label: "Net Profit / Loss", key: "net_profit", format: v => (v >= 0 ? "+" : "") + "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2 }) },
    { label: "Total Return %", key: "return_pct", format: v => (v >= 0 ? "+" : "") + Number(v).toFixed(2) + "%" },
    { label: "Win Rate %", key: "win_rate", format: v => Number(v).toFixed(1) + "%" },
    { label: "Trades in Window", key: "trades_count", format: v => String(v) },
    { label: "Max Drawdown %", key: "max_drawdown_pct", format: v => Number(v).toFixed(2) + "%" }
  ];

  let bodyHtml = "";
  metrics.forEach(m => {
    bodyHtml += `<tr><td style="font-weight: 700; color: var(--text-muted);">${m.label}</td>`;
    
    // Find best value for highlighting
    let bestVal = null;
    if (m.key === "return_pct" || m.key === "final_capital" || m.key === "win_rate") {
      bestVal = Math.max(...comparisons.map(c => c.simulation[m.key]));
    } else if (m.key === "max_drawdown_pct") {
      bestVal = Math.min(...comparisons.map(c => c.simulation[m.key]));
    }

    comparisons.forEach(c => {
      const rawVal = c.simulation[m.key];
      const formatted = m.format(rawVal);
      const isPositive = typeof rawVal === "number" && rawVal > 0 && (m.key === "net_profit" || m.key === "return_pct");
      const isNegative = typeof rawVal === "number" && rawVal < 0 && (m.key === "net_profit" || m.key === "return_pct");
      const isBest = bestVal !== null && rawVal === bestVal && comparisons.length > 1;

      let style = "font-weight: 800;";
      if (isPositive) style += " color: var(--color-win);";
      if (isNegative) style += " color: var(--color-loss);";

      bodyHtml += `<td style="${style}">
        ${formatted} ${isBest ? '<span title="Best in group">👑</span>' : ''}
      </td>`;
    });
    bodyHtml += `</tr>`;
  });

  tbody.innerHTML = bodyHtml;
}
