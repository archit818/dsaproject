// trader.js - High-performance interactive rug plots, ROI simulator, risk charts, and trade table

let equityChartInstance = null;
let monthlyChartInstance = null;
let underwaterChartInstance = null;
let rawRugData = null;
let currentTradesPage = 1;
let rug1State = { hoverIndex: -1, trades: [] };
let rug2State = { hoverIndex: -1, trades: [] };

document.addEventListener("DOMContentLoaded", () => {
  const traderId = window.TRADER_ID;
  if (!traderId) return;

  const startInput = document.getElementById("simStartDate");
  const endInput = document.getElementById("simEndDate");
  const principalInput = document.getElementById("simPrincipal");
  const btnRun = document.getElementById("btnRunSimulation");

  // Setup auto-recalculation when user picks dates or changes principal
  if (startInput) {
    startInput.addEventListener("change", () => {
      validateDateInputs();
      runSimulation();
    });
  }
  if (endInput) {
    endInput.addEventListener("change", () => {
      validateDateInputs();
      runSimulation();
    });
  }
  if (principalInput) {
    principalInput.addEventListener("change", () => runSimulation());
  }
  if (btnRun) {
    btnRun.addEventListener("click", () => runSimulation());
  }

  // Handle window resize for sharp canvas redrawing
  window.addEventListener("resize", () => {
    if (rawRugData) {
      drawRugPlot1(rawRugData);
      drawRugPlot2(rawRugData.pnl_ticks);
    }
  });

  // 1. Fetch trader detailed telemetry & render charts
  fetchTraderData(traderId);

  // 2. Setup Trade Log pagination & search
  setupTradeTable(traderId);
});

// Helper for quick principal pills
window.setPrincipal = function(amount) {
  const pInput = document.getElementById("simPrincipal");
  if (pInput) {
    pInput.value = amount;
    runSimulation();
  }
};

// Safe date validation so start date never exceeds end date
function validateDateInputs() {
  const startInput = document.getElementById("simStartDate");
  const endInput = document.getElementById("simEndDate");
  if (!startInput || !endInput) return;

  const minStart = window.START_DATE || "2021-01-01";
  const maxEnd = "2026-01-01";

  // Clamp within global bounds
  if (startInput.value < minStart) startInput.value = minStart;
  if (startInput.value > maxEnd) startInput.value = maxEnd;
  if (endInput.value > maxEnd) endInput.value = maxEnd;
  if (endInput.value < minStart) endInput.value = minStart;

  // Ensure start <= end
  if (startInput.value > endInput.value) {
    endInput.value = startInput.value;
  }
}

// Helper for quick date presets - carefully respects bounds
window.setPresetRange = function(preset) {
  const startInput = document.getElementById("simStartDate");
  const endInput = document.getElementById("simEndDate");
  const maxEnd = "2026-01-01";
  const minStart = window.START_DATE || "2021-01-01";

  endInput.value = maxEnd;

  if (preset === "full") {
    startInput.value = minStart;
  } else if (preset === "1y") {
    // 1 year back from 2026-01-01 is 2025-01-01
    startInput.value = minStart > "2025-01-01" ? minStart : "2025-01-01";
  } else if (preset === "6m") {
    // 6 months back from 2026-01-01 is 2025-07-01
    startInput.value = minStart > "2025-07-01" ? minStart : "2025-07-01";
  }

  validateDateInputs();
  runSimulation();
};

async function fetchTraderData(traderId) {
  try {
    const res = await fetch(`/api/trader/${traderId}`);
    const data = await res.json();
    if (data.error) {
      console.error(data.error);
      return;
    }

    rawRugData = data.rug_data;

    // Render Monthly Density Bar Chart & Rug Plot 1
    renderMonthlyDensity(data.stats.monthly_breakdown);
    initRugPlot1(data.rug_data);

    // Render Rug Plot 2 (Profit & Loss Distribution)
    initRugPlot2(data.rug_data.pnl_ticks);

    // Render Underwater Drawdown Chart
    renderUnderwaterChart(data.underwater_data);

    // Render Trading Hours Heatmap
    renderHeatmap(data.heatmap_data);

    // Initial simulation run with default values
    runSimulation();
  } catch (err) {
    console.error("Error loading trader telemetry:", err);
  }
}

// ================= 1. Monthly Density Bar Chart =================
function renderMonthlyDensity(monthlyData) {
  const ctx = document.getElementById("monthlyDensityChart");
  if (!ctx || !monthlyData || !monthlyData.length) return;

  const labels = monthlyData.map(m => m.month);
  const trades = monthlyData.map(m => m.trades);
  const winRates = monthlyData.map(m => m.win_rate);

  if (monthlyChartInstance) monthlyChartInstance.destroy();

  monthlyChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Trades Executed",
          data: trades,
          backgroundColor: "rgba(245, 197, 24, 0.75)",
          hoverBackgroundColor: "#f5c518",
          borderRadius: 4,
          borderWidth: 1,
          borderColor: "rgba(245, 197, 24, 0.9)"
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#161b22",
          titleColor: "#f5c518",
          bodyColor: "#f8fafc",
          borderColor: "rgba(255,255,255,0.12)",
          borderWidth: 1,
          callbacks: {
            afterLabel: function(context) {
              const idx = context.dataIndex;
              return [
                `Win Rate: ${winRates[idx]}%`,
                `Monthly Return: ${monthlyData[idx].return_pct >= 0 ? '+' : ''}${monthlyData[idx].return_pct}%`,
                `Concentration: ${monthlyData[idx].density_pct}% of total trades`
              ];
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#64748b", font: { size: 10 } }
        },
        y: {
          grid: { color: "rgba(255,255,255,0.05)" },
          ticks: { color: "#64748b", font: { size: 10 } }
        }
      }
    }
  });
}

// ================= 2. Rug Plot 1: Monthly Density & Timeline Rug =================
function initRugPlot1(rugData) {
  const canvas = document.getElementById("rugPlot1Canvas");
  if (!canvas || !rugData || !rugData.timeline.length) return;

  rug1State.trades = rugData.timeline;
  drawRugPlot1(rugData);

  // Mousemove interactive tracking
  canvas.addEventListener("mousemove", (e) => {
    handleRug1Hover(e, rugData);
  });

  canvas.addEventListener("mouseleave", () => {
    rug1State.hoverIndex = -1;
    hideFloatingTooltip();
    drawRugPlot1(rugData);
  });
}

function drawRugPlot1(rugData) {
  const canvas = document.getElementById("rugPlot1Canvas");
  const container = document.getElementById("rug1Container");
  if (!canvas || !container || !rugData.timeline.length) return;

  const ctx = canvas.getContext("2d");
  const rect = container.getBoundingClientRect();
  const width = Math.floor(rect.width);
  const height = Math.floor(rect.height);

  if (width <= 0 || height <= 0) return;

  // Reset resolution
  canvas.width = width;
  canvas.height = height;

  const trades = rugData.timeline;
  const timestamps = trades.map(d => new Date(d.t).getTime());
  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps);
  const timeSpan = maxTime - minTime || 1;

  ctx.clearRect(0, 0, width, height);

  // Background subtle guide lines
  ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 6; i++) {
    const gx = (width / 7) * i;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }

  // Draw ticks
  trades.forEach((trade, idx) => {
    const t = new Date(trade.t).getTime();
    const x = ((t - minTime) / timeSpan) * (width - 24) + 12;

    const isHovered = (idx === rug1State.hoverIndex);

    if (isHovered) {
      // Highlighted golden tick
      ctx.strokeStyle = "#f5c518";
      ctx.lineWidth = 3;
    } else {
      ctx.strokeStyle = trade.is_win ? "rgba(16, 185, 129, 0.7)" : "rgba(244, 63, 94, 0.7)";
      ctx.lineWidth = 1.6;
    }

    ctx.beginPath();
    ctx.moveTo(x, 8);
    ctx.lineTo(x, height - 8);
    ctx.stroke();
  });

  // Draw vertical tracking cursor if hovered
  if (rug1State.hoverIndex >= 0 && rug1State.hoverIndex < trades.length) {
    const hoveredTrade = trades[rug1State.hoverIndex];
    const ht = new Date(hoveredTrade.t).getTime();
    const hx = ((ht - minTime) / timeSpan) * (width - 24) + 12;

    ctx.strokeStyle = "rgba(245, 197, 24, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx, height);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function handleRug1Hover(e, rugData) {
  const canvas = document.getElementById("rugPlot1Canvas");
  if (!canvas || !rugData.timeline.length) return;

  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const width = rect.width;

  const trades = rugData.timeline;
  const timestamps = trades.map(d => new Date(d.t).getTime());
  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps);
  const timeSpan = maxTime - minTime || 1;

  const targetTime = minTime + ((mouseX - 12) / (width - 24)) * timeSpan;

  // Find closest trade
  let closestIdx = 0;
  let minDiff = Infinity;
  trades.forEach((tr, idx) => {
    const diff = Math.abs(new Date(tr.t).getTime() - targetTime);
    if (diff < minDiff) {
      minDiff = diff;
      closestIdx = idx;
    }
  });

  rug1State.hoverIndex = closestIdx;
  drawRugPlot1(rugData);

  const trade = trades[closestIdx];
  const monthStr = trade.t.substring(0, 7);
  const mInfo = (rugData.monthly_counts || []).find(m => m.month === monthStr);
  const monthTradeCount = mInfo ? mInfo.count : "—";

  showFloatingTooltip(e.clientX, e.clientY, {
    header: `Trade Execution @ ${trade.t}`,
    rows: [
      { label: "Month", val: monthStr },
      { label: "Trades in Month", val: `${monthTradeCount} trades` },
      { label: "Option Strike", val: trade.strike },
      { label: "Result", val: `${trade.pnl >= 0 ? '+' : ''}${trade.pnl}% (${trade.is_win ? 'WIN' : 'LOSS'})`, isWin: trade.is_win }
    ]
  });
}

// ================= 3. Rug Plot 2: P&L Distribution Spectrum =================
function initRugPlot2(pnlTicks) {
  const canvas = document.getElementById("rugPlot2Canvas");
  if (!canvas || !pnlTicks || !pnlTicks.length) return;

  rug2State.trades = pnlTicks;
  drawRugPlot2(pnlTicks);

  canvas.addEventListener("mousemove", (e) => {
    handleRug2Hover(e, pnlTicks);
  });

  canvas.addEventListener("mouseleave", () => {
    rug2State.hoverIndex = -1;
    hideFloatingTooltip();
    drawRugPlot2(pnlTicks);
  });
}

function drawRugPlot2(pnlTicks) {
  const canvas = document.getElementById("rugPlot2Canvas");
  const container = document.getElementById("rug2Container");
  if (!canvas || !container || !pnlTicks.length) return;

  const ctx = canvas.getContext("2d");
  const rect = container.getBoundingClientRect();
  const width = Math.floor(rect.width);
  const height = Math.floor(rect.height);

  if (width <= 0 || height <= 0) return;

  canvas.width = width;
  canvas.height = height;

  const centerY = height / 2;
  const timestamps = pnlTicks.map(d => new Date(d.t).getTime());
  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps);
  const timeSpan = maxTime - minTime || 1;

  ctx.clearRect(0, 0, width, height);

  // Center zero line
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, centerY);
  ctx.lineTo(width, centerY);
  ctx.stroke();

  // Find max absolute pnl for height scaling
  const maxPnl = Math.max(...pnlTicks.map(t => Math.abs(t.pnl))) || 10;
  const maxBarH = centerY - 10;

  pnlTicks.forEach((tick, idx) => {
    const t = new Date(tick.t).getTime();
    const x = ((t - minTime) / timeSpan) * (width - 24) + 12;
    const barH = Math.min((Math.abs(tick.pnl) / maxPnl) * maxBarH, maxBarH);

    const isHovered = (idx === rug2State.hoverIndex);

    if (isHovered) {
      ctx.strokeStyle = "#f5c518";
      ctx.lineWidth = 3;
    } else {
      ctx.strokeStyle = tick.pnl >= 0 ? "#10b981" : "#f43f5e";
      ctx.lineWidth = 1.8;
    }

    ctx.beginPath();
    if (tick.pnl >= 0) {
      // Win extends upward
      ctx.moveTo(x, centerY);
      ctx.lineTo(x, centerY - Math.max(barH, 4));
    } else {
      // Loss extends downward
      ctx.moveTo(x, centerY);
      ctx.lineTo(x, centerY + Math.max(barH, 4));
    }
    ctx.stroke();
  });
}

function handleRug2Hover(e, pnlTicks) {
  const canvas = document.getElementById("rugPlot2Canvas");
  if (!canvas || !pnlTicks.length) return;

  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const width = rect.width;

  const timestamps = pnlTicks.map(d => new Date(d.t).getTime());
  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps);
  const timeSpan = maxTime - minTime || 1;

  const targetTime = minTime + ((mouseX - 12) / (width - 24)) * timeSpan;

  let closestIdx = 0;
  let minDiff = Infinity;
  pnlTicks.forEach((tick, idx) => {
    const diff = Math.abs(new Date(tick.t).getTime() - targetTime);
    if (diff < minDiff) {
      minDiff = diff;
      closestIdx = idx;
    }
  });

  rug2State.hoverIndex = closestIdx;
  drawRugPlot2(pnlTicks);

  const t = pnlTicks[closestIdx];
  const isWin = t.pnl >= 0;

  showFloatingTooltip(e.clientX, e.clientY, {
    header: `P&L Tick @ ${t.t}`,
    rows: [
      { label: "Option Strike", val: t.strike },
      { label: "Entry Price", val: `₹${t.entry_price.toFixed(2)}` },
      { label: "Exit Price", val: `₹${t.exit_price.toFixed(2)}` },
      { label: "Net P&L", val: `${isWin ? '+' : ''}${t.pnl.toFixed(2)}%`, isWin: isWin },
      { label: "Outcome", val: isWin ? "Target Hit (WIN)" : "Stop-Loss Hit (LOSS)", isWin: isWin }
    ]
  });
}

// ================= Floating Tooltip UI =================
function showFloatingTooltip(clientX, clientY, data) {
  const tt = document.getElementById("rugTooltip");
  if (!tt) return;

  let html = `<div class="tt-header">${data.header}</div>`;
  data.rows.forEach(r => {
    const valClass = r.isWin === true ? 'win' : r.isWin === false ? 'loss' : '';
    html += `<div class="tt-row">
      <span class="tt-label">${r.label}:</span>
      <span class="tt-val ${valClass}">${r.val}</span>
    </div>`;
  });

  tt.innerHTML = html;
  tt.style.display = "block";

  // Prevent overflowing window right or bottom edge
  const ttWidth = 230;
  const ttHeight = 130;
  let posX = clientX + 14;
  let posY = clientY - 40;

  if (posX + ttWidth > window.innerWidth) {
    posX = clientX - ttWidth - 14;
  }
  if (posY + ttHeight > window.innerHeight) {
    posY = window.innerHeight - ttHeight - 10;
  }
  if (posY < 10) posY = 10;

  tt.style.left = posX + "px";
  tt.style.top = posY + "px";
}

function hideFloatingTooltip() {
  const tt = document.getElementById("rugTooltip");
  if (tt) tt.style.display = "none";
}

// ================= 4. Underwater Drawdown Chart =================
function renderUnderwaterChart(underwaterData) {
  const ctx = document.getElementById("underwaterChart");
  if (!ctx || !underwaterData || !underwaterData.length) return;

  const labels = underwaterData.map(d => d.t.split(" ")[0]);
  const dds = underwaterData.map(d => -Math.abs(d.drawdown));

  if (underwaterChartInstance) underwaterChartInstance.destroy();

  underwaterChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Drawdown %",
          data: dds,
          borderColor: "#f43f5e",
          backgroundColor: "rgba(244, 63, 94, 0.2)",
          fill: true,
          tension: 0.15,
          pointRadius: 0,
          borderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#161b22",
          titleColor: "#f43f5e",
          bodyColor: "#f8fafc",
          callbacks: {
            title: function(context) {
              return `Date: ${context[0].label}`;
            },
            label: function(context) {
              return `Drawdown: ${context.parsed.y.toFixed(2)}% below peak`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#64748b", font: { size: 10 }, maxTicksLimit: 6 }
        },
        y: {
          max: 0,
          grid: { color: "rgba(255,255,255,0.05)" },
          ticks: {
            color: "#64748b",
            font: { size: 10 },
            callback: function(val) { return val + "%"; }
          }
        }
      }
    }
  });
}

// ================= 5. Best Trading Hours Heatmap =================
function renderHeatmap(heatmapData) {
  const container = document.getElementById("heatmapContainer");
  if (!container || !heatmapData || !heatmapData.cells) return;

  const days = heatmapData.days;
  const hours = heatmapData.hours;
  const cells = heatmapData.cells;

  let html = `<table class="heatmap-table"><thead><tr><th>Hour</th>`;
  days.forEach(d => {
    html += `<th>${d.substring(0, 3)}</th>`;
  });
  html += `</tr></thead><tbody>`;

  hours.forEach((h, hIdx) => {
    html += `<tr><td style="font-size: 0.75rem; color: var(--text-dim); text-align: center; font-weight: 700;">${h}</td>`;
    days.forEach((d, dIdx) => {
      const cell = cells.find(c => c.day_idx === dIdx && c.hour === h) || { count: 0, win_rate: 0, avg_pnl: 0 };
      
      let bg = "rgba(255, 255, 255, 0.03)";
      let border = "var(--border-color)";
      let textColor = "var(--text-muted)";

      if (cell.count > 0) {
        if (cell.win_rate >= 50) {
          const alpha = Math.min(0.25 + (cell.win_rate / 100) * 0.45, 0.85);
          bg = `rgba(16, 185, 129, ${alpha})`;
          border = "rgba(16, 185, 129, 0.45)";
          textColor = "#ffffff";
        } else {
          const alpha = Math.min(0.2 + ((50 - cell.win_rate) / 50) * 0.4, 0.75);
          bg = `rgba(244, 63, 94, ${alpha})`;
          border = "rgba(244, 63, 94, 0.45)";
          textColor = "#ffffff";
        }
      }

      const tooltip = `Day: ${d}\nHour: ${h}\nTrades: ${cell.count}\nWin Rate: ${cell.win_rate}%\nAvg PnL: ${cell.avg_pnl >= 0 ? '+' : ''}${cell.avg_pnl}%`;

      html += `<td>
        <div class="heat-cell" style="background: ${bg}; border-color: ${border};" title="${tooltip}">
          <span class="heat-cell-trades" style="color: ${textColor};">${cell.count > 0 ? cell.count + ' tr' : '—'}</span>
          <span class="heat-cell-winrate" style="color: ${textColor}; opacity: 0.85;">${cell.count > 0 ? cell.win_rate + '%' : ''}</span>
        </div>
      </td>`;
    });
    html += `</tr>`;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;
}

// ================= 6. Personalized ROI & Capital Simulator =================
async function runSimulation() {
  const traderId = window.TRADER_ID;
  const startInput = document.getElementById("simStartDate");
  const endInput = document.getElementById("simEndDate");
  const principalInput = document.getElementById("simPrincipal");

  if (!startInput || !endInput || !principalInput) return;

  validateDateInputs();

  const startDate = startInput.value;
  const endDate = endInput.value;
  const principal = parseFloat(principalInput.value) || 100000;

  try {
    const res = await fetch("/api/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trader_id: traderId,
        start_date: startDate,
        end_date: endDate,
        principal: principal
      })
    });

    const sim = await res.json();
    if (sim.error) {
      console.warn("Simulation notice:", sim.error);
      return;
    }

    // Update summary metrics
    document.getElementById("resStartingCapital").textContent = formatINR(sim.starting_capital);
    const finalElem = document.getElementById("resFinalCapital");
    finalElem.textContent = formatINR(sim.final_capital);
    finalElem.className = `sim-metric-val ${sim.net_profit >= 0 ? 'profit' : 'loss'}`;

    const profitElem = document.getElementById("resNetProfit");
    profitElem.textContent = (sim.net_profit >= 0 ? "+" : "") + formatINR(sim.net_profit);
    profitElem.className = `sim-metric-val ${sim.net_profit >= 0 ? 'profit' : 'loss'}`;

    const roiElem = document.getElementById("resReturnPct");
    roiElem.textContent = (sim.return_pct >= 0 ? "+" : "") + sim.return_pct.toFixed(2) + "%";
    roiElem.className = `sim-metric-val ${sim.return_pct >= 0 ? 'profit' : 'loss'}`;

    document.getElementById("resTradesCount").textContent = sim.trades_count;
    document.getElementById("resWinRate").textContent = sim.win_rate.toFixed(1) + "%";
    document.getElementById("simDateLabel").textContent = `${startDate} → ${endDate}`;

    // Render Equity Line Graph
    renderSimulationChart(sim.equity_curve, principal);
  } catch (err) {
    console.error("Simulation failed:", err);
  }
}

function renderSimulationChart(equityCurve, startingCapital) {
  const ctx = document.getElementById("simulationEquityChart");
  if (!ctx || !equityCurve || !equityCurve.length) return;

  const labels = equityCurve.map(p => p.t);
  const values = equityCurve.map(p => p.capital);

  if (equityChartInstance) equityChartInstance.destroy();

  const isProfitable = values[values.length - 1] >= startingCapital;
  const lineColor = isProfitable ? "#10b981" : "#f43f5e";
  const glowColor = isProfitable ? "rgba(16, 185, 129, 0.15)" : "rgba(244, 63, 94, 0.15)";

  equityChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Portfolio Capital (INR)",
          data: values,
          borderColor: lineColor,
          backgroundColor: glowColor,
          fill: true,
          tension: 0.15,
          borderWidth: 2.5,
          pointRadius: values.length > 80 ? 0 : 3,
          pointHoverRadius: 6,
          pointHoverBackgroundColor: "#f5c518",
          pointHoverBorderColor: "#ffffff"
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#161b22",
          titleColor: "#f5c518",
          bodyColor: "#f8fafc",
          borderColor: "rgba(255,255,255,0.12)",
          borderWidth: 1,
          callbacks: {
            title: function(context) {
              return `Trade Date: ${context[0].label}`;
            },
            label: function(context) {
              const cap = context.parsed.y;
              const idx = context.dataIndex;
              const pnl = equityCurve[idx] ? equityCurve[idx].pnl : 0;
              const gain = cap - startingCapital;
              const gainPct = ((cap - startingCapital) / startingCapital) * 100;
              return [
                `Capital: ₹${cap.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
                `Net Gain: ${gain >= 0 ? '+' : ''}₹${gain.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (${gainPct >= 0 ? '+' : ''}${gainPct.toFixed(2)}%)`,
                `Trade P&L: ${pnl >= 0 ? '+' : ''}${pnl}%`
              ];
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: "#64748b",
            font: { size: 10 },
            maxTicksLimit: 8,
            callback: function(val, index) {
              const lbl = this.getLabelForValue(val);
              return lbl ? lbl.split(" ")[0] : "";
            }
          }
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

// ================= 7. Trade Log Table =================
function setupTradeTable(traderId) {
  const searchInput = document.getElementById("tradeSearchInput");
  const btnPrev = document.getElementById("btnPrevPage");
  const btnNext = document.getElementById("btnNextPage");

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      currentTradesPage = 1;
      loadTradesPage(traderId, currentTradesPage, searchInput.value);
    });
  }

  if (btnPrev) {
    btnPrev.addEventListener("click", () => {
      if (currentTradesPage > 1) {
        currentTradesPage--;
        loadTradesPage(traderId, currentTradesPage, searchInput ? searchInput.value : "");
      }
    });
  }

  if (btnNext) {
    btnNext.addEventListener("click", () => {
      currentTradesPage++;
      loadTradesPage(traderId, currentTradesPage, searchInput ? searchInput.value : "");
    });
  }

  loadTradesPage(traderId, 1, "");
}

async function loadTradesPage(traderId, page, search) {
  try {
    const res = await fetch(`/api/trades/${traderId}?page=${page}&per_page=15&search=${encodeURIComponent(search)}`);
    const data = await res.json();
    const tbody = document.getElementById("tradesTableBody");
    const pageInfo = document.getElementById("pageInfo");
    const btnPrev = document.getElementById("btnPrevPage");
    const btnNext = document.getElementById("btnNextPage");

    if (!tbody) return;

    if (!data.trades || data.trades.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-dim); padding: 2rem;">No trade records matched.</td></tr>`;
      if (pageInfo) pageInfo.textContent = "0 records";
      if (btnPrev) btnPrev.disabled = true;
      if (btnNext) btnNext.disabled = true;
      return;
    }

    let rowsHtml = "";
    data.trades.forEach(t => {
      const isWin = t.is_win;
      rowsHtml += `<tr>
        <td style="color: var(--text-dim); font-size: 0.8rem;">#${t.index}</td>
        <td>${t.entry_time}</td>
        <td>${t.exit_time}</td>
        <td><strong>${t.strike}</strong></td>
        <td>₹${t.entry_price.toFixed(2)}</td>
        <td>₹${t.exit_price.toFixed(2)}</td>
        <td><span class="pnl-badge ${isWin ? 'win' : 'loss'}">${isWin ? '+' : ''}${t.pnl}%</span></td>
        <td>${isWin ? '✅ Target Hit' : '🛑 Stop-Loss Hit'}</td>
      </tr>`;
    });

    tbody.innerHTML = rowsHtml;
    if (pageInfo) pageInfo.textContent = `Page ${data.page} of ${data.total_pages} (${data.total} trades total)`;
    if (btnPrev) btnPrev.disabled = data.page <= 1;
    if (btnNext) btnNext.disabled = data.page >= data.total_pages;
  } catch (err) {
    console.error("Failed to load trades page:", err);
  }
}

// Utility currency formatter
function formatINR(amount) {
  return "₹" + Number(amount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}
