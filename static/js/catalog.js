// catalog.js - Real-time search, filter and sort for the Trader Directory

document.addEventListener("DOMContentLoaded", () => {
  const searchInput = document.getElementById("searchInput");
  const channelFilter = document.getElementById("channelFilter");
  const sortSelect = document.getElementById("sortSelect");
  const grid = document.getElementById("tradersGrid");
  const resultsCount = document.getElementById("resultsCount");
  const cards = Array.from(grid.querySelectorAll(".trader-card"));

  function updateCatalog() {
    const query = searchInput.value.trim().toLowerCase();
    const selectedChannel = channelFilter.value;
    const sortMode = sortSelect.value;

    let visibleCards = [];

    // Filter cards
    cards.forEach(card => {
      const name = card.getAttribute("data-name") || "";
      const channel = card.getAttribute("data-channel") || "";

      const matchesSearch = !query || name.includes(query) || channel.toLowerCase().includes(query);
      const matchesChannel = selectedChannel === "ALL" || channel === selectedChannel;

      if (matchesSearch && matchesChannel) {
        card.style.display = "flex";
        visibleCards.push(card);
      } else {
        card.style.display = "none";
      }
    });

    // Sort visible cards
    visibleCards.sort((a, b) => {
      let valA, valB;
      switch (sortMode) {
        case "return":
          valA = parseFloat(a.getAttribute("data-return")) || 0;
          valB = parseFloat(b.getAttribute("data-return")) || 0;
          return valB - valA;
        case "winrate":
          valA = parseFloat(a.getAttribute("data-winrate")) || 0;
          valB = parseFloat(b.getAttribute("data-winrate")) || 0;
          return valB - valA;
        case "trades":
          valA = parseInt(a.getAttribute("data-trades")) || 0;
          valB = parseInt(b.getAttribute("data-trades")) || 0;
          return valB - valA;
        case "drawdown":
          valA = parseFloat(a.getAttribute("data-drawdown")) || 0;
          valB = parseFloat(b.getAttribute("data-drawdown")) || 0;
          return valA - valB; // lower drawdown is better
        case "trades_per_day":
          valA = parseFloat(a.getAttribute("data-tpd")) || 0;
          valB = parseFloat(b.getAttribute("data-tpd")) || 0;
          return valB - valA;
        default:
          return 0;
      }
    });

    // Reorder DOM elements
    visibleCards.forEach(card => grid.appendChild(card));

    // Update count display
    resultsCount.textContent = `Showing ${visibleCards.length} profiles`;
  }

  // Event Listeners
  searchInput.addEventListener("input", updateCatalog);
  channelFilter.addEventListener("change", updateCatalog);
  sortSelect.addEventListener("change", updateCatalog);
});

