[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Supa24/makefun-rubiks-6dec/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Supa24/makefun-rubiks-6dec/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

# Rubik's Cube Solver — make.fun bounty entry

Entry for the make.fun bounty [Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206): `main.ts` (Node 22, no dependencies) reads each `/input/<id>/cube.txt` facelet string and writes a half-turn-metric solution to `/output/<id>/solution.txt`.

## Method

Kociemba's two-phase algorithm, written from the cubie model up: twist/flip/slice coordinates for phase 1 and corner/UD-edge/slice permutations for phase 2, with BFS pruning tables generated at startup (no stored tables). Phase-1 solutions are enumerated by increasing depth and each is finished with an optimal phase-2 search, keeping the shortest complete solution found.

The same search runs on six views of each cube — the three choices of U/D axis, each also inverted — and the shortest mapped-back solution wins. Different views reach different two-phase decompositions, which is where most of the move savings come from.

## Timeout safety

The wall is budgeted by deterministic work, never by the clock: each view gets a fixed node budget, the first complete solution is always found before any budget can cut the search, and every improvement replaces a valid best-so-far answer. Two runs therefore produce byte-identical output, and the total work is bounded well inside the 60-second limit for the 10-cube set (about a third of it locally, including table generation).

## Licence

MIT — see `LICENSE`.
