import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";

import { OpenAI } from "openai";
import Tesseract from "tesseract.js";
import axios from "axios";
import { fromPath } from "pdf2pic";
import pdfParse from "pdf-parse";

dotenv.config();


const API_KEY = process.env.AI_DEVS_KEY!;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const PDF_PATH = path.resolve(__dirname, "../notatnik-rafala.pdf");
const QUESTIONS_URL = `https://c3ntrala.ag3nts.org/data/${API_KEY}/notes.json`;

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

// --- Pobieranie pytań ---
async function fetchQuestions(): Promise<Record<string, string>> {
  const { data } = await axios.get(QUESTIONS_URL);
  return data;
}

// --- Wyciąganie tekstu z PDF (strony 1-18) ---
async function extractTextFromPdf(pdfPath: string): Promise<string> {
  const pdfBuffer = fs.readFileSync(pdfPath);
  const data = await pdfParse(pdfBuffer);
  return data.text;
}

// --- Konwersja strony 19 do PNG ---
async function convertPageToPng(pdfPath: string, pageNum: number, output: string): Promise<string> {
  const converter = fromPath(pdfPath, {
    density: 300,
    saveFilename: output,
    savePath: "./tmp"
  });
  const result = await converter(pageNum);
  if (!result.path) throw new Error("PNG path not found after conversion");
  return result.path;
}

// --- OCR na PNG ---
async function runOcr(imagePath: string): Promise<string> {
  const { data: { text } } = await Tesseract.recognize(imagePath, "pol");
  return text;
}

// --- OpenAI GPT-4o: Odpowiedź na jedno pytanie ---
async function getAnswerForQuestion(question: string, context: string): Promise<string> {
  const completion = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [
      { role: "system", content: "Odpowiadaj zwięźle i precyzyjnie tylko na podstawie podanego kontekstu notatnika Rafała. Jeśli odpowiedź jest niejasna, domyśl się na podstawie przesłanek. Odpowiadaj jednym zdaniem." },
      { role: "user", content: `${context}\nPYTANIE: ${question}` },
    ],
    max_tokens: 120,
    temperature: 0
  });
  return (completion.choices[0].message.content || "").trim();
}

// --- Wysyłanie raportu do centrali ---
async function sendReport(answers: Record<string, string>) {
  const payload = {
    task: "notes",
    apikey: API_KEY,
    answer: answers
  };
  const { data } = await axios.post("https://c3ntrala.ag3nts.org/report", payload, {
    headers: { "Content-Type": "application/json" }
  });
  return data;
}

// --- Główna logika ---
async function main() {
  // Pobierz pytania
  const questions = await fetchQuestions();
  // Wyciągnij tekst z PDF (strony 1-18)
  const textZpdf = await extractTextFromPdf(PDF_PATH);

  // Konwersja strony 19 (ostatniej) na PNG
  if (!fs.existsSync("./tmp")) fs.mkdirSync("./tmp");
  const ocrPngPath = await convertPageToPng(PDF_PATH, 19, "notatka_str19");

  // OCR strony 19
  const ocrText = await runOcr(ocrPngPath);

  // Przygotuj pełny kontekst
  const context =
    `Treść notatnika (strony 1-18):\n${textZpdf}\n\nTekst OCR (strona 19, uwaga na możliwe błędy OCR!):\n${ocrText}\n`;

  // Iteruj po pytaniach i generuj odpowiedzi
  const answers: Record<string, string> = {};
  for (const [nr, pytanie] of Object.entries(questions)) {
    console.log(`Odpowiadam na pytanie ${nr}: ${pytanie}`);
    answers[nr] = await getAnswerForQuestion(pytanie, context);
    console.log(`Odpowiedź: ${answers[nr]}`);
  }

  // Wyślij raport do centrali
  const result = await sendReport(answers);
  console.log("Wynik raportu:", result);
}

main().catch(e => {
  console.error("Błąd:", e);
  process.exit(1);
});
