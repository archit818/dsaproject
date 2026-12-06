import os
import sys
from pathlib import Path
from flask import Flask, render_template, request, jsonify, abort

# Add current directory to path
current_dir = Path(__file__).parent.resolve()
sys.path.append(str(current_dir))

from trader_engine import engine, sanitize_id

app = Flask(
    __name__,
    template_folder=str(current_dir / "templates"),
    static_folder=str(current_dir / "static")
)


@app.route("/")
def index():
    """IMDB-style Trader Directory & Hall of Fame."""
    traders = engine.list_traders()

    # Calculate Leaderboard Awards
    top_return = max(traders, key=lambda x: x["total_return_pct"]) if traders else None
    top_winrate = max(traders, key=lambda x: x["win_rate"]) if traders else None
    lowest_drawdown = min(traders, key=lambda x: x["max_drawdown_pct"]) if traders else None
    most_active = max(traders, key=lambda x: x["total_trades"]) if traders else None

    # Get unique channels for filter pills
    channels = sorted(list({t["channel"] for t in traders}))

    return render_template(
        "index.html",
        traders=traders,
        channels=channels,
        awards={
            "top_return": top_return,
            "top_winrate": top_winrate,
            "lowest_drawdown": lowest_drawdown,
            "most_active": most_active
        }
    )


@app.route("/trader/<trader_id>")
def trader_profile(trader_id):
    """Detailed Trader Profile Page."""
    traders = engine.list_traders()
    trader = next((t for t in traders if t["id"] == trader_id), None)
    if not trader:
        abort(404, description=f"Trader with ID '{trader_id}' not found.")

    stats = engine.get_trader_stats(trader_id)
    return render_template("trader.html", trader=trader, stats=stats)


@app.route("/compare")
def compare_page():
    """Head-to-head comparison tool for 2 or 3 traders."""
    traders = engine.list_traders()
    selected = request.args.getlist("id")
    if not selected:
        # Default select top 2 traders
        selected = [t["id"] for t in traders[:2]]
    elif len(selected) == 1:
        # User clicked compare on a single trader card: pair with another top trader
        second = "boomingbulls" if selected[0] != "boomingbulls" else "powerofstocks"
        if second in [t["id"] for t in traders]:
            selected.append(second)
        else:
            other = next((t["id"] for t in traders if t["id"] != selected[0]), None)
            if other:
                selected.append(other)
    return render_template("compare.html", traders=traders, selected_ids=selected)


# ---------------- API Endpoints ---------------- #

@app.route("/api/traders")
def api_traders():
    """Get all traders summary list."""
    return jsonify({"traders": engine.list_traders()})


@app.route("/api/trader/<trader_id>")
def api_trader_detail(trader_id):
    """Get full trader details, rug plots, heatmap, and underwater drawdown data."""
    stats = engine.get_trader_stats(trader_id)
    if not stats:
        return jsonify({"error": "Trader not found"}), 404

    rug_data = engine.get_rugplot_trades_data(trader_id)
    underwater_data = engine.get_drawdown_underwater_data(trader_id)
    heatmap_data = engine.get_trading_hours_heatmap(trader_id)

    return jsonify({
        "trader_id": trader_id,
        "stats": stats,
        "rug_data": rug_data,
        "underwater_data": underwater_data,
        "heatmap_data": heatmap_data
    })


@app.route("/api/simulate", methods=["POST"])
def api_simulate():
    """Simulate personalized compounding return for a trader over a custom date range."""
    payload = request.get_json(force=True, silent=True) or {}
    trader_id = payload.get("trader_id")
    start_date = payload.get("start_date")
    end_date = payload.get("end_date")
    principal = float(payload.get("principal", 100000.0))

    if not trader_id or not start_date or not end_date:
        return jsonify({"error": "Missing parameters (trader_id, start_date, end_date)"}), 400

    result = engine.simulate_custom_roi(trader_id, start_date, end_date, principal)
    return jsonify(result)


@app.route("/api/compare", methods=["POST"])
def api_compare():
    """Simulate comparison across multiple traders over the same date range."""
    payload = request.get_json(force=True, silent=True) or {}
    trader_ids = payload.get("trader_ids", [])
    start_date = payload.get("start_date")
    end_date = payload.get("end_date")
    principal = float(payload.get("principal", 100000.0))

    if not trader_ids or not start_date or not end_date:
        return jsonify({"error": "Missing parameters (trader_ids, start_date, end_date)"}), 400

    results = engine.simulate_comparison(trader_ids, start_date, end_date, principal)
    return jsonify({"comparisons": results})


@app.route("/api/trades/<trader_id>")
def api_trades(trader_id):
    """Paginated trade records for the data table."""
    df = engine.get_trader_df(trader_id)
    if df.empty:
        return jsonify({"trades": [], "total": 0})

    page = int(request.args.get("page", 1))
    per_page = int(request.args.get("per_page", 20))
    search = request.args.get("search", "").strip().lower()

    records = []
    for idx, row in df.iterrows():
        pnl = round(float(row["Percentage_PnL"]), 2)
        strike = str(row["Option_Traded"])
        entry_t = row["Entry_Date_Time"].strftime("%Y-%m-%d %H:%M")
        exit_t = row["Exit_Date_Time"].strftime("%Y-%m-%d %H:%M")

        if search and search not in strike.lower() and search not in entry_t:
            continue

        records.append({
            "index": idx + 1,
            "entry_time": entry_t,
            "exit_time": exit_t,
            "strike": strike,
            "entry_price": round(float(row["Entry_Price"]), 2),
            "exit_price": round(float(row["Exit_Price"]), 2),
            "pnl": pnl,
            "is_win": pnl > 0
        })

    total = len(records)
    start_idx = (page - 1) * per_page
    end_idx = start_idx + per_page
    sliced = records[start_idx:end_idx]

    return jsonify({
        "trades": sliced,
        "total": total,
        "page": page,
        "total_pages": max(1, (total + per_page - 1) // per_page)
    })


if __name__ == "__main__":
    print("\n========================================================")
    print("  QUANTFLIX - Options Trader Performance Dashboard")
    print("  Running on: http://localhost:5000")
    print("========================================================\n")
    app.run(host="0.0.0.0", port=5000, debug=False)

