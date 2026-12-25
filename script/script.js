// Page code: reads the inputs, runs the solver, and shows the steps.
const { METHODS, solve } = TransportSolver;
const $ = (id) => document.getElementById(id);

const MAX_SIZE = 12;
const PLAY_DELAY = 1600;
const EXAMPLE = {
    costs: [[19, 30, 50, 10], [70, 30, 40, 60], [40, 8, 70, 20]],
    supply: [7, 9, 18],
    demand: [5, 8, 7, 14],
};

let rows = 3;
let cols = 4;
let results = []; // one solved result per method
let current = null; // the result being played
let frames = []; // everything the player can show for it
let frame = 0;
let timer = null;

// ------------------------------- Input grid -------------------------------

const inputId = (r, c) => `cell-${r}-${c}`; // r === rows is demand, c === cols is supply

function inputLabel(r, c) {
    if (r === rows) return `Demand of D${c + 1}`;
    if (c === cols) return `Supply of S${r + 1}`;
    return `Cost from S${r + 1} to D${c + 1}`;
}

function drawInputs(values) {
    let html = `<thead><tr><td class="blank"></td>`;
    for (let c = 0; c < cols; c++) html += `<th scope="col">D${c + 1}</th>`;
    html += `<th scope="col">Supply</th></tr></thead><tbody>`;
    for (let r = 0; r <= rows; r++) {
        html += `<tr><th scope="row">${r === rows ? "Demand" : "S" + (r + 1)}</th>`;
        for (let c = 0; c <= cols; c++) {
            if (r === rows && c === cols) {
                html += `<td class="blank"></td>`;
                continue;
            }
            const edge = r === rows || c === cols ? "edge" : "";
            html += `<td class="${edge}"><input type="text" inputmode="decimal" autocomplete="off"
                id="${inputId(r, c)}" aria-label="${inputLabel(r, c)}" /></td>`;
        }
        html += "</tr>";
    }
    $("inputTable").innerHTML = html + "</tbody>";
    eachInput((input, r, c) => (input.value = values(r, c) ?? ""));
}

function eachInput(fn) {
    for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
            if (r === rows && c === cols) continue;
            fn($(inputId(r, c)), r, c);
        }
    }
}

// Changes the grid size and keeps what was already typed.
function resize() {
    const newRows = Number($("rowInp").value);
    const newCols = Number($("colInp").value);
    const valid = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_SIZE;
    if (!valid(newRows) || !valid(newCols)) {
        showError(`Use a whole number from 1 to ${MAX_SIZE} for the grid size.`);
        return;
    }
    const costs = {};
    const supply = [];
    const demand = [];
    eachInput((input, r, c) => {
        if (r === rows) demand[c] = input.value;
        else if (c === cols) supply[r] = input.value;
        else costs[`${r},${c}`] = input.value;
    });
    rows = newRows;
    cols = newCols;
    drawInputs((r, c) => {
        if (r === rows) return demand[c];
        if (c === cols) return supply[r];
        return costs[`${r},${c}`];
    });
    problemChanged();
}

function loadExample() {
    rows = EXAMPLE.supply.length;
    cols = EXAMPLE.demand.length;
    $("rowInp").value = rows;
    $("colInp").value = cols;
    drawInputs((r, c) => {
        if (r === rows) return EXAMPLE.demand[c];
        if (c === cols) return EXAMPLE.supply[r];
        return EXAMPLE.costs[r][c];
    });
    problemChanged();
}

function showError(text) {
    $("error").textContent = text;
}

// Old answers must not sit next to new numbers.
function problemChanged() {
    showError("");
    showResults(false);
}

function showResults(visible) {
    if (!visible) stop();
    $("welcome").hidden = visible;
    $("compare").hidden = !visible;
    $("steps").hidden = !visible;
}

// Fills cells from a copied spreadsheet block, starting at the focused cell.
function pasteBlock(event) {
    const text = event.clipboardData.getData("text").replace(/\r/g, "").replace(/\n$/, "");
    if (!/[\t\n]/.test(text)) return;
    event.preventDefault();
    const [, startRow, startCol] = event.target.id.split("-").map(Number);
    text.split("\n").forEach((line, i) => {
        line.split("\t").forEach((value, j) => {
            const input = $(inputId(startRow + i, startCol + j));
            if (!input) return;
            input.value = value.trim();
            input.removeAttribute("aria-invalid");
        });
    });
    problemChanged();
}

function readProblem() {
    const costs = Array.from({ length: rows }, () => []);
    const supply = [];
    const demand = [];
    const bad = [];
    eachInput((input, r, c) => {
        const text = input.value.trim();
        const value = Number(text);
        const isAmount = r === rows || c === cols;
        const ok = text !== "" && Number.isFinite(value) && !(isAmount && value < 0);
        input.setAttribute("aria-invalid", String(!ok));
        if (!ok) bad.push([input, inputLabel(r, c), text, isAmount]);
        if (r === rows) demand[c] = value;
        else if (c === cols) supply[r] = value;
        else costs[r][c] = value;
    });
    if (bad.length) {
        const [input, label, text, isAmount] = bad[0];
        const more = bad.length > 1 ? ` ${bad.length} cells need fixing.` : "";
        const problem = text === "" ? "is empty" : `must be a number${isAmount ? ", 0 or more" : ""}`;
        showError(`${label} ${problem}.${more}`);
        input.focus();
        return null;
    }
    if (![...supply].some((x) => x > 0) || !demand.some((x) => x > 0)) {
        showError("Add some supply and some demand to solve.");
        return null;
    }
    return { costs, supply, demand };
}

// ------------------------------- Comparison -------------------------------

function solveAll(event) {
    event.preventDefault();
    showError("");
    const problem = readProblem();
    if (!problem) {
        showResults(false);
        return;
    }
    results = METHODS.map((m) => ({
        ...m,
        ...solve(problem.costs, problem.supply, problem.demand, m.id),
    }));
    const optimum = results[0].best.total;
    $("optimum").textContent = show(optimum);
    // Bars start at zero, so they only make sense when no cost is negative.
    const highest = Math.max(...results.map((m) => m.start.total));
    const bars = optimum >= 0 && highest > 0;
    $("methods").innerHTML = results
        .map((m) => {
            const extra = tidy(m.start.total - optimum);
            const width = (x) => `style="width:${(100 * x) / highest}%"`;
            const bar = `<span class="bar"><i ${width(optimum)}></i><i class="extra" ${width(extra)}></i></span>`;
            return `<button type="button" class="method" data-id="${m.id}">
                <span class="name">${m.name}</span>
                <strong>${show(m.start.total)}</strong>
                ${bars ? bar : ""}
                <small>${extra ? `${show(extra)} more than the cheapest` : "Already the cheapest"}</small>
            </button>`;
        })
        .join("");
    showResults(true);
    // Open the method that gets closest on its own.
    const closest = results.reduce((a, b) => (b.start.total <= a.start.total ? b : a));
    selectMethod(closest.id);
    if (matchMedia("(max-width: 900px)").matches) {
        $("compare").scrollIntoView({ block: "start" });
    }
}


function selectMethod(id) {
    stop();
    current = results.find((m) => m.id === id);
    document.querySelectorAll(".method").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.id === id));
    });
    frames = [{ type: "start" }, ...current.start.steps, ...current.best.steps];
    $("stepsTitle").textContent = `${current.name}, step by step`;
    $("scrub").max = frames.length - 1;
    $("scrub").style.setProperty("--thumb", `${100 / frames.length}%`);
    $("segments").innerHTML = frames.map((f) => `<i class="${f.type}"></i>`).join("");
    $("stage").classList.toggle("wide", current.problem.demand.length > 5);
    goTo(0);
}

// ------------------------------ Step player ------------------------------

const tidy = (x) => Math.round(x * 1e6) / 1e6;
const show = (x) => tidy(x).toLocaleString("en-US", { maximumFractionDigits: 6 });
const units = (x) => `${show(x)} ${x === 1 ? "unit" : "units"}`;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

const isDummyRow = (r) => current.problem.dummy === "row" && r === current.problem.supply.length - 1;
const isDummyCol = (c) => current.problem.dummy === "column" && c === current.problem.demand.length - 1;
const rowName = (r) => (isDummyRow(r) ? "Dummy" : `S${r + 1}`);
const colName = (c) => (isDummyCol(c) ? "Dummy" : `D${c + 1}`);
const rowPhrase = (r) => (isDummyRow(r) ? "the dummy row" : `row ${rowName(r)}`);
const colPhrase = (c) => (isDummyCol(c) ? "the dummy column" : `column ${colName(c)}`);
const capital = (text) => text[0].toUpperCase() + text.slice(1);

function startText() {
    const { dummy, totalSupply, totalDemand } = current.problem;
    if (dummy === "column") {
        return ["Balance the problem", `Supply (${show(totalSupply)}) is more than demand (${show(totalDemand)}), so a dummy destination with zero cost takes the extra ${show(totalSupply - totalDemand)}.`];
    }
    if (dummy === "row") {
        return ["Balance the problem", `Demand (${show(totalDemand)}) is more than supply (${show(totalSupply)}), so a dummy source with zero cost covers the missing ${show(totalDemand - totalSupply)}.`];
    }
    return ["Starting table", `Supply and demand are both ${show(totalSupply)}, so the problem is already balanced.`];
}

function reasonText(step) {
    const [r, c] = step.cell;
    if (current.method === "northWest") return "This is the top-left route still open.";
    if (current.method === "leastCost") return "This is the cheapest route still open.";
    if (current.method === "rowMinima") return `This is the cheapest open route in ${rowPhrase(r)}.`;
    if (current.method === "columnMinima") return `This is the cheapest open route in ${colPhrase(c)}.`;
    if (!step.penalties) return "Only one row or column is left, so take its cheapest route.";
    const { side, index, value } = step.penalties;
    const line = capital(side === "row" ? rowPhrase(index) : colPhrase(index));
    return `${line} has the biggest penalty (${show(value)}), so use its cheapest route.`;
}

function allocateText(step) {
    const [r, c] = step.cell;
    const cost = current.problem.costs[r][c];
    let move = `Send ${units(step.amount)} from ${rowName(r)} to ${colName(c)} at ${show(cost)} each, adding ${show(step.amount * cost)}.`;
    if (isDummyCol(c)) move = `${rowName(r)} keeps ${units(step.amount)} it doesn't need to ship.`;
    if (isDummyRow(r)) move = `${colName(c)} goes short by ${units(step.amount)}.`;
    return `${reasonText(step)} ${move}`;
}

function improveText(step) {
    const [r, c] = step.enter;
    const route = `${rowName(r)} to ${colName(c)}`;
    if (step.amount === 0) {
        return `${route} would save ${show(step.saving)} per unit, but nothing can move around this loop yet. Marking the route as used opens up the next improvement.`;
    }
    return `Using ${route} saves ${show(step.saving)} per unit. Move ${units(step.amount)} around the marked loop, and the cost drops from ${show(step.before)} to ${show(step.total)}.`;
}

function frameText(step) {
    if (step.type === "start") return startText();
    if (step.type === "allocate") return [`Build the plan: move ${frame} of ${current.start.steps.length}`, allocateText(step)];
    if (step.type === "improve") return [`Improve the plan: round ${frame - current.start.steps.length}`, improveText(step)];
    const text = `No unused route would lower the cost, so ${show(step.total)} is the cheapest possible.`;
    return ["Cheapest plan found", current.best.steps.length === 1
        ? `${text} ${current.name} got there without any improving.`
        : `${text} ${current.name} started at ${show(current.start.total)}.`];
}

function goTo(index) {
    frame = Math.max(0, Math.min(index, frames.length - 1));
    const step = frames[frame];
    const [title, body] = frameText(step);
    $("stepTitle").textContent = title;
    $("stepBody").textContent = body;
    const building = frame < current.start.steps.length;
    $("totalLabel").textContent = building ? "Cost so far:" : "Plan cost:";
    $("stepTotal").textContent = show(step.total ?? 0);
    $("scrub").value = frame;
    $("scrub").setAttribute("aria-valuetext", `${frame + 1} of ${frames.length}: ${title}`);
    [...$("segments").children].forEach((s, i) => {
        s.classList.toggle("done", i <= frame);
        s.classList.toggle("now", i === frame);
    });
    $("backBtn").disabled = frame === 0;
    $("nextBtn").disabled = frame === frames.length - 1;
    drawStep(step);
    drawMap(step);
}

function drawStep(step) {
    const { costs, supply, demand } = current.problem;
    const improving = step.type === "improve" || step.type === "optimal";
    const supplyLeft = step.supplyLeft || supply;
    const demandLeft = step.demandLeft || demand;
    const pen = step.penalties;
    const penaltyMethod = current.method === "penalty" && !improving;

    const head = (name) => `<th scope="col">${name}</th>`;
    let html = `<thead><tr><td class="blank"></td>` + demand.map((_, c) => head(colName(c))).join("");
    html += improving ? head("u") : head("Supply left");
    if (penaltyMethod) html += head("Penalty");
    html += "</tr></thead><tbody>";

    const penaltyCell = (side, index) => {
        const value = pen ? pen[side === "row" ? "rows" : "cols"][index] : null;
        const picked = pen && pen.side === side && pen.index === index;
        return `<td class="edge ${picked ? "picked" : ""}">${value === null ? "" : show(value)}</td>`;
    };

    costs.forEach((line, r) => {
        html += `<tr><th scope="row">${rowName(r)}</th>`;
        line.forEach((cost, c) => {
            const amount = step.plan ? step.plan[r][c] : 0;
            const classes = [];
            let badge = "";
            if (amount > 0) classes.push("used");
            if (step.type === "allocate") {
                if (same(step.cell, [r, c])) classes.push("active");
                else if (!amount && (!supplyLeft[r] || !demandLeft[c])) classes.push("closed");
            }
            if (step.type === "improve") {
                const at = step.loop.findIndex((cell) => same(cell, [r, c]));
                if (at >= 0) {
                    classes.push(at % 2 ? "minus" : "plus");
                    badge = `<span class="badge">${at % 2 ? "−" : "+"}${show(step.amount)}</span>`;
                }
            }
            html += `<td class="${classes.join(" ")}"><span class="cost">${show(cost)}</span>
                <span class="amount">${amount > 0 ? show(amount) : ""}</span>${badge}</td>`;
        });
        html += `<td class="edge">${show(improving ? step.u[r] : supplyLeft[r])}</td>`;
        if (penaltyMethod) html += penaltyCell("row", r);
        html += "</tr>";
    });

    html += `<tr><th scope="row">${improving ? "v" : "Demand left"}</th>`;
    html += demand.map((_, c) => `<td class="edge">${show(improving ? step.v[c] : demandLeft[c])}</td>`).join("");
    html += `<td class="blank"></td>${penaltyMethod ? `<td class="blank"></td>` : ""}</tr>`;
    if (penaltyMethod) {
        html += `<tr><th scope="row">Penalty</th>${demand.map((_, c) => penaltyCell("column", c)).join("")}<td class="blank"></td><td class="blank"></td></tr>`;
    }
    $("stepTable").innerHTML = html + "</tbody>";
}

// Sources on the left, destinations on the right, thicker lines for more units.
// Only the routes that change in this step get a number, to keep it readable.
function drawMap(step) {
    const { supply, demand } = current.problem;
    const WIDTH = 460;
    const GAP = 68;
    const NODE = { w: 88, h: 46 };
    const height = Math.max(supply.length, demand.length) * GAP;
    const yOf = (i, count) => height / 2 + (i - (count - 1) / 2) * GAP;
    const biggest = Math.max(...supply, ...demand);
    const showIdle = supply.length * demand.length <= 30; // more becomes a web
    const lines = { idle: "", used: "", changed: "" };
    let labels = "";

    supply.forEach((_, r) => demand.forEach((_, c) => {
        const amount = step.plan ? step.plan[r][c] : 0;
        const at = step.type === "improve" ? step.loop.findIndex((x) => same(x, [r, c])) : -1;
        const active = step.type === "allocate" && same(step.cell, [r, c]);
        let kind = amount > 0 ? "used" : "idle";
        if (active) kind = "active";
        if (at >= 0) kind = at % 2 ? "minus" : "plus";
        if (kind === "idle" && !showIdle) return;

        const [x1, y1] = [NODE.w, yOf(r, supply.length)];
        const [x2, y2] = [WIDTH - NODE.w, yOf(c, demand.length)];
        const thickness = amount > 0 ? 2 + (10 * amount) / biggest : kind === "idle" ? 1 : 2;
        const line = `<line class="route ${kind}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${thickness}" />`;
        if (kind === "idle" || kind === "used") {
            lines[kind] += line;
            return;
        }
        lines.changed += line;
        const text = active ? show(amount) : `${at % 2 ? "−" : "+"}${show(step.amount)}`;
        const t = kind === "minus" ? 0.7 : 0.3;
        const w = 16 + text.length * 9;
        labels += `<g class="routeLabel ${kind}" transform="translate(${x1 + (x2 - x1) * t} ${y1 + (y2 - y1) * t})">
            <rect x="${-w / 2}" y="-12" width="${w}" height="24" rx="12" /><text dy="5">${text}</text></g>`;
    }));

    const node = (x, y, name, detail, dummy, done) =>
        `<g class="node ${dummy ? "dummy" : ""} ${done ? "done" : ""}" transform="translate(${x} ${y - NODE.h / 2})">
            <rect width="${NODE.w}" height="${NODE.h}" rx="8" />
            <text class="nodeName" x="${NODE.w / 2}" y="20">${name}</text>
            <text class="nodeDetail" x="${NODE.w / 2}" y="37">${detail}</text></g>`;
    const detail = (list, i, all, word) => (list ? `${show(list[i])} left` : `${word} ${show(all[i])}`);
    const nodes =
        supply.map((_, r) => node(1, yOf(r, supply.length), rowName(r), detail(step.supplyLeft, r, supply, "has"), isDummyRow(r), step.supplyLeft?.[r] === 0)).join("") +
        demand.map((_, c) => node(WIDTH - NODE.w - 1, yOf(c, demand.length), colName(c), detail(step.demandLeft, c, demand, "needs"), isDummyCol(c), step.demandLeft?.[c] === 0)).join("");

    $("map").innerHTML = `<svg viewBox="0 0 ${WIDTH} ${height}" role="img" aria-label="Map of the routes used in this step. The table shows the same plan.">
        ${lines.idle}${lines.used}${lines.changed}${nodes}${labels}</svg>`;
}

function stop() {
    clearInterval(timer);
    timer = null;
    $("playBtn").textContent = "Play";
}

function togglePlay() {
    if (timer) {
        stop();
        return;
    }
    goTo(frame === frames.length - 1 ? 0 : frame + 1);
    $("playBtn").textContent = "Pause";
    timer = setInterval(() => {
        goTo(frame + 1);
        if (frame === frames.length - 1) stop();
    }, PLAY_DELAY);
}

function moveTo(index) {
    stop();
    goTo(index);
}

// --------------------------------- Events ---------------------------------

$("problemForm").addEventListener("submit", solveAll);
$("inputTable").addEventListener("input", (e) => {
    e.target.removeAttribute("aria-invalid");
    problemChanged();
});
$("inputTable").addEventListener("paste", pasteBlock);
$("inputTable").addEventListener("keydown", (e) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!by) return;
    const [, r, c] = e.target.id.split("-").map(Number);
    const next = $(inputId(r + by, c));
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.select();
});
document.querySelectorAll("[data-size]").forEach((button) => {
    button.addEventListener("click", () => {
        const input = $(button.dataset.size);
        const size = (Number(input.value) || 1) + Number(button.dataset.by);
        input.value = Math.min(MAX_SIZE, Math.max(1, size));
        resize();
    });
});
$("rowInp").addEventListener("change", resize);
$("colInp").addEventListener("change", resize);
$("exampleBtn").addEventListener("click", loadExample);
$("clearBtn").addEventListener("click", () => {
    drawInputs(() => "");
    problemChanged();
});
$("methods").addEventListener("click", (e) => {
    const button = e.target.closest(".method");
    if (button) selectMethod(button.dataset.id);
});
$("backBtn").addEventListener("click", () => moveTo(frame - 1));
$("nextBtn").addEventListener("click", () => moveTo(frame + 1));
$("playBtn").addEventListener("click", togglePlay);
$("scrub").addEventListener("input", (e) => moveTo(Number(e.target.value)));

drawInputs(() => "");
