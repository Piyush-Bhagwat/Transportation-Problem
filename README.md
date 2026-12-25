# Transportation Problem Solver

Finds the cheapest way to ship goods from sources to destinations, and shows every step.

- Five starting methods: North West, Least Cost, Row Minima, Column Minima and Penalty (Vogel's)
- MODI, which improves any starting plan until it is the cheapest possible
- Unbalanced problems are balanced with a dummy row or column

Open `index.html` in a browser to use it. There is nothing to install.

The solving logic is in `script/solver.js` and the page code is in `script/script.js`.
Run the tests with `node --test`.

The first version, from October 2022, is kept under the Git tag `original-2022`.
