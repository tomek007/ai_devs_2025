import { MAP_DESCRIPTIONS } from "./map";
import bodyParser from "body-parser";
// server.ts
import express from "express";
import { parseInstruction } from "./parser";

const app = express();
const PORT = 3000;

app.use(bodyParser.json());

app.post("/webhook", (req, res) => {
  const instruction = req.body.instruction;
  if (!instruction) {
    return res.status(400).json({ description: "błąd danych" });
  }

  const { x, y } = parseInstruction(instruction);

  let desc = (MAP_DESCRIPTIONS[y] && MAP_DESCRIPTIONS[y][x]) || "brak danych";
  // max dwa słowa
  desc = desc.split(" ").slice(0, 2).join(" ");

  res.status(200).json({ description: desc });
});

app.listen(PORT, () => {
  console.log(`API ready on http://localhost:${PORT}/webhook`);
});
