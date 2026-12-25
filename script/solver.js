// Pure solving logic: no page code in here. Every method returns a list of
// steps, and the page decides how to show them.
(function (root) {
    const METHODS = [
        { id: "northWest", name: "North West" },
        { id: "leastCost", name: "Least Cost" },
        { id: "rowMinima", name: "Row Minima" },
        { id: "columnMinima", name: "Column Minima" },
        { id: "penalty", name: "Penalty (Vogel's)" },
    ];

    const EPS = 1e-9;
    const tidy = (x) => Math.round(x * 1e6) / 1e6; // hides 0.1 + 0.2 noise
    const sum = (list) => tidy(list.reduce((a, b) => a + b, 0));
    const emptyPlan = (p) => p.costs.map((r) => r.map(() => 0));

    function planCost(costs, plan) {
        let total = 0;
        plan.forEach((r, i) => r.forEach((x, j) => (total += x * costs[i][j])));
        return tidy(total);
    }

    // Adds a dummy row or column when supply and demand don't match.
    function balance(costs, supply, demand) {
        const p = {
            costs: costs.map((r) => [...r]),
            supply: [...supply],
            demand: [...demand],
            totalSupply: sum(supply),
            totalDemand: sum(demand),
            dummy: null,
        };
        const gap = tidy(p.totalSupply - p.totalDemand);
        if (gap > 0) {
            p.costs.forEach((r) => r.push(0));
            p.demand.push(gap);
            p.dummy = "column";
        } else if (gap < 0) {
            p.costs.push(demand.map(() => 0));
            p.supply.push(-gap);
            p.dummy = "row";
        }
        return p;
    }

    // ---------------------------- Starting plans ----------------------------

    function buildPlan(p, method) {
        const { costs } = p;
        const supply = [...p.supply];
        const demand = [...p.demand];
        const plan = emptyPlan(p);
        const steps = [];

        const openRows = () => supply.flatMap((s, i) => (s > 0 ? [i] : []));
        const openCols = () => demand.flatMap((d, j) => (d > 0 ? [j] : []));
        const amountAt = ([r, c]) => Math.min(supply[r], demand[c]);
        const leftoverAt = ([r, c]) => Math.max(supply[r], demand[c]);

        // Cheapest cell. Ties go to the bigger allocation, then to the
        // smaller remainder.
        function cheapest(rows, cols) {
            let best = null;
            for (const r of rows) {
                for (const c of cols) {
                    const cell = [r, c];
                    const diff =
                        best &&
                        (costs[r][c] - costs[best[0]][best[1]] ||
                            amountAt(best) - amountAt(cell) ||
                            leftoverAt(cell) - leftoverAt(best));
                    if (!best || diff < 0) best = cell;
                }
            }
            return best;
        }

        // Gap between the two cheapest open costs (equal costs give 0).
        function gap(values) {
            const [a, b] = values.sort((x, y) => x - y);
            return b === undefined ? 0 : tidy(b - a);
        }

        function byPenalty(rows, cols) {
            if (rows.length === 1 || cols.length === 1) {
                return { cell: cheapest(rows, cols) };
            }
            const lines = [
                ...rows.map((r) => ({
                    side: "row",
                    index: r,
                    value: gap(cols.map((c) => costs[r][c])),
                    cell: cheapest([r], cols),
                })),
                ...cols.map((c) => ({
                    side: "column",
                    index: c,
                    value: gap(rows.map((r) => costs[r][c])),
                    cell: cheapest(rows, [c]),
                })),
            ];
            const best = lines.reduce((a, b) =>
                b.value > a.value ||
                (b.value === a.value && amountAt(b.cell) > amountAt(a.cell))
                    ? b
                    : a
            );
            const penalties = {
                rows: supply.map(() => null),
                cols: demand.map(() => null),
                side: best.side,
                index: best.index,
                value: best.value,
            };
            lines.forEach((l) => {
                penalties[l.side === "row" ? "rows" : "cols"][l.index] = l.value;
            });
            return { cell: best.cell, penalties };
        }

        const choose = {
            northWest: (rows, cols) => ({ cell: [rows[0], cols[0]] }),
            leastCost: (rows, cols) => ({ cell: cheapest(rows, cols) }),
            rowMinima: (rows, cols) => ({ cell: cheapest([rows[0]], cols) }),
            columnMinima: (rows, cols) => ({ cell: cheapest(rows, [cols[0]]) }),
            penalty: byPenalty,
        }[method];

        for (;;) {
            const rows = openRows();
            const cols = openCols();
            if (!rows.length || !cols.length) break;

            const { cell, penalties = null } = choose(rows, cols);
            const [r, c] = cell;
            const amount = amountAt(cell);
            supply[r] = tidy(supply[r] - amount);
            demand[c] = tidy(demand[c] - amount);
            plan[r][c] = amount;

            steps.push({
                type: "allocate",
                cell,
                amount,
                penalties,
                supplyLeft: [...supply],
                demandLeft: [...demand],
                plan: plan.map((x) => [...x]),
                total: planCost(costs, plan),
            });
        }
        return { plan, steps, total: planCost(costs, plan) };
    }

    // --------------------------------- MODI ---------------------------------

    // MODI needs exactly rows + columns - 1 used cells that form no loop.
    // If the plan has fewer, the cheapest harmless cells join with amount 0.
    function startingBasis(p, plan) {
        const n = p.supply.length;
        const group = [...p.supply, ...p.demand].map((_, i) => i);
        const find = (x) => (group[x] === x ? x : find(group[x]));
        const basis = [];
        const cells = [];
        plan.forEach((r, i) => r.forEach((x, j) => cells.push([i, j, x])));
        cells.sort(
            (a, b) =>
                (b[2] > 0) - (a[2] > 0) ||
                p.costs[a[0]][a[1]] - p.costs[b[0]][b[1]]
        );
        for (const [r, c] of cells) {
            const a = find(r);
            const b = find(n + c);
            if (a === b) continue;
            group[a] = b;
            basis.push([r, c]);
        }
        return basis;
    }

    // Walks the used cells from a row to a column, as a list of cells.
    function pathBetween(basis, row, col) {
        const seen = new Set(["r" + row]);
        const queue = [{ side: "r", index: row, path: [] }];
        while (queue.length) {
            const { side, index, path } = queue.shift();
            if (side === "c" && index === col) return path;
            for (const cell of basis) {
                if (cell[side === "r" ? 0 : 1] !== index) continue;
                const next = side === "r" ? "c" : "r";
                const nextIndex = cell[side === "r" ? 1 : 0];
                if (seen.has(next + nextIndex)) continue;
                seen.add(next + nextIndex);
                queue.push({ side: next, index: nextIndex, path: [...path, cell] });
            }
        }
        throw new Error("The plan's cells are not connected");
    }

    // Solves u[row] + v[column] = cost over the used cells, from u[0] = 0.
    function potentials(p, basis) {
        const u = p.supply.map(() => null);
        const v = p.demand.map(() => null);
        u[0] = 0;
        for (let pass = 0; pass < basis.length; pass++) {
            for (const [r, c] of basis) {
                if (u[r] !== null && v[c] === null) v[c] = tidy(p.costs[r][c] - u[r]);
                else if (v[c] !== null && u[r] === null) u[r] = tidy(p.costs[r][c] - v[c]);
            }
        }
        return { u, v };
    }

    function improve(p, startPlan) {
        const plan = startPlan.map((r) => [...r]);
        const steps = [];
        let basis = startingBasis(p, plan);

        for (let round = 0; ; round++) {
            if (round > 5000) throw new Error("MODI did not finish");
            const { u, v } = potentials(p, basis);

            // Take the route that saves the most. After many rounds take the
            // first one that saves, which can never go round in circles.
            let enter = null;
            let saving = EPS;
            search: for (let r = 0; r < u.length; r++) {
                for (let c = 0; c < v.length; c++) {
                    const s = tidy(u[r] + v[c] - p.costs[r][c]);
                    if (s > saving) {
                        enter = [r, c];
                        saving = s;
                        if (round > 200) break search;
                    }
                }
            }

            if (!enter) {
                const total = planCost(p.costs, plan);
                steps.push({ type: "optimal", u, v, plan: plan.map((r) => [...r]), total });
                return { plan, steps, total };
            }

            const before = planCost(p.costs, plan);
            const loop = [enter, ...pathBetween(basis, enter[0], enter[1])];
            const giving = loop.filter((_, i) => i % 2 === 1);
            const amount = Math.min(...giving.map(([r, c]) => plan[r][c]));
            const leave = giving
                .filter(([r, c]) => plan[r][c] === amount)
                .sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
            loop.forEach(([r, c], i) => {
                plan[r][c] = tidy(plan[r][c] + (i % 2 ? -amount : amount));
            });
            basis = basis.filter((cell) => cell !== leave);
            basis.push(enter);

            steps.push({
                type: "improve",
                enter,
                loop,
                amount,
                saving,
                before,
                u,
                v,
                plan: plan.map((r) => [...r]),
                total: planCost(p.costs, plan),
            });
        }
    }

    function solve(costs, supply, demand, method) {
        const problem = balance(costs, supply, demand);
        const start = buildPlan(problem, method);
        const best = improve(problem, start.plan);
        return { method, problem, start, best };
    }

    const api = { METHODS, balance, solve };
    if (typeof module !== "undefined") module.exports = api;
    else root.TransportSolver = api;
})(this);
