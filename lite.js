import { game } from "./games.js";
onmessage = ({ data: { kind, cols, s, ms } }) =>
  postMessage(game(kind, cols).analyze(s, ms));
