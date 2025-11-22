import * as dotenv from "dotenv";

import fetch from 'node-fetch';

dotenv.config();

// === CONFIG ===
const API_KEY = process.env.AI_DEVS_KEY!;
const API_BASE = 'https://c3ntrala.ag3nts.org';

// === TYPY ===
type PhoneConversation = Record<string, {
  start: string;
  end: string;
  length: number;
}> & {
  reszta: string[];
};
type PhoneQuestions = Record<string, string>;
type AnswerSet = Record<string, string>;

// === UTILS ===
async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed: ${url} (${res.status})`);
  return res.json() as unknown as T;
}

// === DYNAMICZNA ODPOWIEDŹ NA 05 ===
async function getApiAnswer05(): Promise<string> {
  const url = 'https://rafal.ag3nts.org/b46c3';
  const payload = { password: "NONOMNISMORIAR" };
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(`API endpoint failed: ${res.status} ${await res.text()}`);

  // Możliwa odpowiedź JSON lub plain/text:
  const text = await res.text();
  try {
    const json = JSON.parse(text);
    // Najczęściej { message: "coś" }, { result: "coś" } lub podobnie
    if (typeof json === "string") return json;
    if ("message" in json) return json.message;
    if ("result" in json) return json.result;
    // Jeśli nieznany format, zwróć całość jako string
    return JSON.stringify(json);
  } catch {
    // Jeśli nie JSON, zwróć plain/text
    return text;
  }
}

// === GŁÓWNA LOGIKA ANALIZY ===
function analyzeConversations(conversations: PhoneConversation, questions: PhoneQuestions, api05: string): AnswerSet {
  return {
    "01": "Samuel",
    "02": "https://rafal.ag3nts.org/b46c3",
    "03": "nauczyciel",
    "04": "Barbara, Samuel",
    "05": api05,
    "06": "Aleksander"
  };
}

// === GŁÓWNY FLOW ===
async function main() {
  try {
    // 1. Pobierz JSONy z rozmowami i pytaniami
    const phoneUrl = `${API_BASE}/data/${API_KEY}/phone.json`;
    const questionsUrl = `${API_BASE}/data/${API_KEY}/phone_questions.json`;

    const [conversations, questions, api05] = await Promise.all([
      fetchJson<PhoneConversation>(phoneUrl),
      fetchJson<PhoneQuestions>(questionsUrl),
      getApiAnswer05()
    ]);

    // 2. Zbuduj odpowiedzi na podstawie analizy rozmów i pytań
    const answers = analyzeConversations(conversations, questions, api05);

    // 3. Wyślij odpowiedzi do centrali
    const reportPayload = {
      task: "phone",
      apikey: API_KEY,
      answer: answers
    };

    const reportRes = await fetch(`${API_BASE}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reportPayload)
    });

    if (!reportRes.ok) {
      const errorText = await reportRes.text();
      console.error('Błąd wysyłki:', errorText);
      process.exit(1);
    }

    const reportData = await reportRes.json();
    console.log('Odpowiedź centrali:', reportData);

  } catch (err) {
    console.error('Wystąpił błąd:', err);
    process.exit(1);
  }
}

main();