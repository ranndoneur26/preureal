"""Fase 4 — gràfic il·lustratiu de l'informe: sèrie real de Barcelona
(contractes amb fiança dipositada, Incasòl SODA, 2007→2025) tal com la
Línia d'evolució la mostraria a RentalSharePanel amb LineChart.
Dades: BD local reconstruïda avui (import viu Incasòl SODA qww9-bvhh).
"""
import json

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ACCENT = "#529286"
INK = "#0B1C2C"
GRID = "#D8E2DE"

with open("/tmp/bcn_flux.json", encoding="utf-8") as f:
    rows = json.load(f)

anys = [r["p"] for r in rows]
vals = [r["v"] for r in rows]

fig, ax = plt.subplots(figsize=(8.8, 3.4), dpi=200, constrained_layout=True)
ax.plot(anys, vals, color=ACCENT, linewidth=2.2, marker="o", markersize=4,
        markerfacecolor=ACCENT, markeredgecolor="white", markeredgewidth=0.8,
        zorder=3)
ax.fill_between(anys, vals, color=ACCENT, alpha=0.10, zorder=2)

ax.set_title(
    "Contractes amb fiança dipositada a Barcelona (2007–2025)",
    fontsize=12, color=INK, fontweight="bold", pad=10,
)
ax.set_ylabel("contractes per any", fontsize=9, color=INK)
ax.set_xlabel("any del període Incasòl", fontsize=9, color=INK)

ax.grid(axis="y", color=GRID, linewidth=0.8, zorder=0)
for spine in ("top", "right"):
    ax.spines[spine].set_visible(False)
for spine in ("left", "bottom"):
    ax.spines[spine].set_color("#B7C4C0")
ax.tick_params(labelsize=8, colors=INK)
ax.set_xticks(anys)
ax.set_xticklabels(anys, rotation=45, ha="right")

# anotació del màxim i del darrer any
imax = vals.index(max(vals))
ax.annotate(f"màx: {vals[imax]:,}".replace(",", "."),
            xy=(anys[imax], vals[imax]), xytext=(0, 10),
            textcoords="offset points", ha="center", fontsize=8, color=INK)
ax.annotate(f"{vals[-1]:,}".replace(",", "."),
            xy=(anys[-1], vals[-1]), xytext=(0, -16),
            textcoords="offset points", ha="center", fontsize=8, color=INK)

fig.savefig("/home/z/my-project/scripts/informe_fase4_bcn.png", dpi=200)
print("PNG creat · punts:", len(anys), "· rang:", anys[0], "→", anys[-1])
