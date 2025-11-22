import OpenAI from "openai";
import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

// ENV zmienne
const API_KEY = process.env.AI_DEVS_KEY;
const OPENAI_KEY = process.env.OPENAI_API_KEY;
const DATA_URL = `https://c3ntrala.ag3nts.org/data/${API_KEY}/cenzura.txt`;
const REPORT_URL = "https://c3ntrala.ag3nts.org/report";

// OpenAI client
const openai = new OpenAI({
  apiKey: OPENAI_KEY,
});

// Pobierz tekst z API
async function fetchData(): Promise<string> {
  const response = await axios.get(DATA_URL, {
    headers: {
      Accept: "text/plain",
    },
  });
  return response.data;
}

// Cenzura z użyciem OpenAI
async function censorTextWithOpenAI(text: string): Promise<string> {
  const prompt = `
Zamień w podanym tekście wszystkie dane osobowe na słowo "CENZURA":
- imię i nazwisko (np. "Jan Kowalski"),
- wiek (np. "32 lata"),
- miasto (np. "Warszawa"),
- ulicę i numer domu (np. "ul. Szeroka 18", "ulicy Długiej 11A").

Zachowaj oryginalny format tekstu: interpunkcję, spacje, styl.
Nie tłumacz, nie komentuj - zwróć tylko zmodyfikowany tekst.
Zamień wszelkie wrażliwe dane (imię + nazwisko, nazwę ulicy + numer, wiek osoby) na słowo CENZURA, ale nic poza tym!
Zadbaj o każdą kropkę, przecinek, spację itp. Nie wolno Ci przeredagowywać tekstu!

Przykładowy tekst:
Podejrzany nazywa się Tomasz Kaczmarek. Jest zameldowany w Poznaniu, ul. Konwaliowa 18. Ma 25 lat.
Tekst po cenzurze:
Podejrzany nazywa się CENZURA. Jest zameldowany w CENZURA, ul. CENZURA. Ma CENZURA lat.

Tekst:
"""
${text}
"""
`;

  const response = await openai.chat.completions.create({
    model: "gpt-4",
    messages: [{ role: "user", content: prompt }],
    temperature: 0,
  });

  const censored = response.choices[0]?.message?.content?.trim();
  if (!censored) throw new Error("❌ OpenAI nie zwróciło odpowiedzi");

  return censored;
}

// Wyślij raport
async function sendReport(answer: string): Promise<void> {
  const cleanedAnswer = answer.replace(/^"""\s*|\s*"""$/g, "").trim();

  const payload = {
    task: "CENZURA",
    apikey: API_KEY,
    answer: cleanedAnswer,
  };

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
  };

  console.log("🔑 API_KEY:", API_KEY);
  console.log("📦 Payload:", JSON.stringify(payload, null, 2));

  const response = await axios.post(REPORT_URL, payload, { headers });
  console.log("✅ Raport wysłany:", response.data);
}

// Główna funkcja
async function main() {
  try {
    if (!API_KEY || !OPENAI_KEY)
      throw new Error("🔑 Brakuje kluczy API w .env");

    console.log("📥 Pobieranie danych...");
    const raw = await fetchData();
    console.log("📄 Otrzymany tekst:\n", raw);

    console.log("\n🧠 Cenzura przez GPT...");
    const censored = await censorTextWithOpenAI(raw);
    console.log("🔒 Tekst po cenzurze:\n", censored);

    console.log("\n📤 Wysyłanie raportu...");
    await sendReport(censored);
  } catch (err: any) {
    console.error("❌ Błąd:", err.message);
  }
}

main();
