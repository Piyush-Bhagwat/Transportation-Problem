// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const { METHODS, solve } = require("../script/solver.js");

const ids = METHODS.map((m) => m.id);

// Independent check: cheapest plan by shortest augmenting paths, no MODI.
function trueOptimum(C, S, D) {
    const n = S.length, m = D.length, N = n + m + 2;
    const g = Array.from({ length: N }, () => []);
    const add = (a, b, cap, w) => {
        g[a].push({ to: b, cap, w, rev: g[b].length });
        g[b].push({ to: a, cap: 0, w: -w, rev: g[a].length - 1 });
    };
    S.forEach((s, i) => {
        add(0, i + 1, s, 0);
        D.forEach((_, j) => add(i + 1, n + 1 + j, 1e9, C[i][j]));
    });
    D.forEach((d, j) => add(n + 1 + j, N - 1, d, 0));
    let total = 0;
    for (;;) {
        const dist = Array(N).fill(Infinity), from = [];
        dist[0] = 0;
        for (let k = 0, changed = true; changed && k < N; k++) {
            changed = false;
            g.forEach((edges, a) => edges.forEach((e) => {
                if (e.cap > 0 && dist[a] + e.w < dist[e.to]) {
                    dist[e.to] = dist[a] + e.w;
                    from[e.to] = [a, e];
                    changed = true;
                }
            }));
        }
        if (dist[N - 1] === Infinity) return total;
        let flow = Infinity;
        for (let x = N - 1; x; x = from[x][0]) flow = Math.min(flow, from[x][1].cap);
        for (let x = N - 1; x; x = from[x][0]) {
            const e = from[x][1];
            e.cap -= flow;
            g[e.to][e.rev].cap += flow;
        }
        total += flow * dist[N - 1];
    }
}

function checkPlan({ problem: p }, plan, total) {
    let cost = 0;
    plan.forEach((r, i) => {
        assert.equal(r.reduce((a, b) => a + b), p.supply[i]);
        r.forEach((x, j) => { assert.ok(x >= 0); cost += x * p.costs[i][j]; });
    });
    p.demand.forEach((d, j) => assert.equal(plan.reduce((a, r) => a + r[j], 0), d));
    assert.equal(cost, total);
}

function checkAll(C, S, D) {
    const optimum = trueOptimum(C, S, D);
    for (const id of ids) {
        const result = solve(C, S, D, id);
        checkPlan(result, result.start.plan, result.start.total);
        result.best.steps.forEach((s) => checkPlan(result, s.plan, s.total));
        assert.equal(result.best.total, optimum, id);
    }
}

let seed = 7;
const random = (a, b) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return a + Math.floor((seed / 2147483648) * (b - a + 1));
};
const list = (n, a, b) => Array.from({ length: n }, () => random(a, b));

test("textbook problem", () => {
    const C = [[19, 30, 50, 10], [70, 30, 40, 60], [40, 8, 70, 20]];
    const totals = ids.map((id) => solve(C, [7, 9, 18], [5, 8, 7, 14], id).start.total);
    assert.deepEqual(totals, [1015, 814, 1110, 779, 779]);
    checkAll(C, [7, 9, 18], [5, 8, 7, 14]);
});

test("2,000 random problems reach the true optimum", () => {
    for (let k = 0; k < 2000; k++) {
        const n = random(1, 6), m = random(1, 6);
        const C = Array.from({ length: n }, () => list(m, 0, 30));
        // Small amounts make ties, zeros and degenerate plans common.
        const high = k % 2 ? 4 : 50;
        checkAll(C, list(n, 0, high), list(m, 0, high));
    }
});

test("cases that broke the original", () => {
    checkAll([[1, 2], [3, 4]], [5, 5], [10, 0]);
    checkAll([[12000, 15000, 11000], [14000, 10500, 13000], [20000, 12500, 10000]],
        [10, 20, 30], [20, 20, 20]);
    checkAll([[-1, 4], [3, -1]], [5, 5], [5, 5]);
});

test("12 x 12 and decimals", () => {
    checkAll(Array.from({ length: 12 }, () => list(12, 1, 99)), list(12, 1, 60), list(12, 1, 60));
    const r = solve([[0.1, 0.2], [0.3, 0.1]], [0.3, 0.6], [0.7, 0.2], "leastCost");
    assert.equal(r.best.total, 0.17); // 0.3*0.1 + 0.4*0.3 + 0.2*0.1
});
