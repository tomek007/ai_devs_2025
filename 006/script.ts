import "dotenv/config";

import FormData from "form-data";
import axios from "axios";
import fs from "fs";
import path from "path";
import unzipper from "unzipper";

const WHISPER_URL = "https://api.openai.com/v1/audio/transcriptions";
const GPT_URL = "https://api.openai.com/v1/chat/completions";
const REPORT_URL = "https://c3ntrala.ag3nts.org/report";

const zipPath = "./006/przesluchania.zip";
const extractDir = "./006/transkrypcje";

async function unzip() {
  await fs
    .createReadStream(zipPath)
    .pipe(unzipper.Extract({ path: extractDir }))
    .promise();
}

async function transcribeAudio(filePath: string): Promise<string> {
  const form = new FormData();
  form.append("file", fs.createReadStream(filePath));
  form.append("model", "whisper-1");
  form.append("language", "pl");

  const res = await axios.post(WHISPER_URL, form, {
    headers: {
      ...form.getHeaders(),
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
  });

  return res.data.text;
}

async function getAllTranscriptions(): Promise<string> {
  const files = fs.readdirSync(extractDir).filter((f) => f.endsWith(".m4a"));
  const results = [];

  for (const file of files) {
    const fullPath = path.join(extractDir, file);
    console.log(`🔊 Transkrybuję: ${file}`);
    const text = await transcribeAudio(fullPath);
    results.push(`--- ${file} ---\n${text}\n`);
  }

  return results.join("\n");
}

function buildPrompt(transkrypcje: string): string {
  return `
Twoim zadaniem jest ustalić, na jakiej ulicy znajduje się konkretny instytut uczelni, gdzie wykłada profesor Andrzej Maj.

Wszystkie potrzebne informacje znajdują się w transkrypcjach przesłuchań świadków (poniżej). Informacje mogą być sprzeczne – analizuj je krok po kroku i postaraj się wyciągnąć wiarygodny wniosek.

TRANSKRYPCJE:
${transkrypcje}

Na podstawie powyższych informacji, odpowiedz tylko jedną linią: jaka to ulica?
`.trim();
}

async function askGPT(prompt: string): Promise<string> {
  const res = await axios.post(
    GPT_URL,
    {
      model: "gpt-4",
      messages: [{ role: "user", content: prompt }],
    },
    {
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
    }
  );

  return res.data.choices[0].message.content.trim();
}

async function sendReport(answer: string) {
  const payload = {
    task: "mp3",
    apikey: process.env.AI_DEVS_KEY,
    answer,
  };

  const res = await axios.post(REPORT_URL, payload, {
    headers: { "Content-Type": "application/json" },
  });

  console.log("✅ Centrala odpowiedziała:", res.data.message);
}

async function main() {
  console.log("📦 Rozpakowuję ZIP...");
  await unzip();

  console.log("📝 Tworzę transkrypcje...");
  const tekst = await getAllTranscriptions();

  console.log("🧠 Buduję prompt...");
  const prompt = buildPrompt(tekst);

  console.log("🤖 Wysyłam do GPT...");
  const odpowiedz = await askGPT(prompt);

  console.log("📬 Wysyłam odpowiedź do centrali:", odpowiedz);
  await sendReport(odpowiedz);
}

main().catch(console.error);
