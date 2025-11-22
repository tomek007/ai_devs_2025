import * as dotenv from "dotenv";

import { OpenAI } from "openai";
import axios from "axios";

dotenv.config();

const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const BANAN_API_KEY = process.env.AI_DEVS_KEY!;
const BASE_URL = "https://c3ntrala.ag3nts.org";

// --- UTILS ---
function normalizeName(str: string) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

// --- 1. POBIERZ NOTATKĘ I WYCIĄGNIJ DANE ---
async function getNoteText() {
  const url = `${BASE_URL}/dane/barbara.txt`;
  const res = await axios.get(url);
  return res.data as string;
}

// --- 2. WYEKSTRAHUJ IMIONA I MIASTA (LLM) ---
async function extractNamesAndCities(
  note: string
): Promise<{ names: string[]; cities: string[] }> {
  const openai = new OpenAI({ apiKey: OPENAI_API_KEY });
  const prompt = `
Oto notatka. Wypisz **po przecinku** wszystkie imiona (w mianowniku, bez polskich znaków, wielkimi literami) oraz miasta (też bez polskich znaków, wielkimi literami), które się w niej pojawiają.
Najpierw imiona, potem miasta, np: 
IMIONA: JAN, ANNA, RAFAŁ
MIASTA: WARSZAWA, LODZ, GDANSK

NOTATKA:
${note}
`;

  const resp = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [
      {
        role: "system",
        content:
          "Wyodrębniaj tylko imiona i miasta zgodnie z poleceniem, zero komentarza.",
      },
      { role: "user", content: prompt },
    ],
    max_tokens: 256,
    temperature: 0,
  });

  const text = resp.choices[0].message.content || "";
  // Prosty parser odpowiedzi
  const namesMatch = text.match(/IMIONA:\s*([A-Z ,]+)/);
  const citiesMatch = text.match(/MIASTA:\s*([A-Z ,]+)/);
  const names = namesMatch
    ? namesMatch[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const cities = citiesMatch
    ? citiesMatch[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  return { names, cities };
}

async function queryPeople(name: string): Promise<string[]> {
  try {
    const { data } = await axios.post(`${BASE_URL}/people`, {
      apikey: BANAN_API_KEY,
      query: name,
    });
    if (data.code === 0) {
      return data.message
        .replace(/,/g, " ")
        .split(/\s+/)
        .map((s: string) => s.trim())
        .filter(Boolean);
    }
    return [];
  } catch (err) {
    return [];
  }
}

async function queryPlaces(city: string): Promise<string[]> {
  try {
    const { data } = await axios.post(`${BASE_URL}/places`, {
      apikey: BANAN_API_KEY,
      query: city,
    });
    if (data.code === 0) {
      return data.message
        .replace(/,/g, " ")
        .split(/\s+/)
        .map((s: string) => s.trim())
        .filter(Boolean);
    }
    return [];
  } catch (err) {
    return [];
  }
}

// --- 5. API /report ---
async function sendReport(city: string) {
  const res = await axios.post(`${BASE_URL}/report`, {
    task: "loop",
    apikey: BANAN_API_KEY,
    answer: city,
  });
  return res.data;
}

// --- 6. GŁÓWNY LOOP ---
async function main() {
  // 1. Notatka i extract
  const note = await getNoteText();
  const { names, cities } = await extractNamesAndCities(note);

  console.log("Start names:", names);
  console.log("Start cities:", cities);

  // 2. Kolejki i zbiory przetworzonych
  const peopleQueue: Set<string> = new Set(names.map(normalizeName));
  const citiesQueue: Set<string> = new Set(cities.map(normalizeName));
  const checkedPeople: Set<string> = new Set();
  const checkedCities: Set<string> = new Set();

  // 3. Loop
  let found = false;
  let foundCity: string | null = null;
  let knownBarbaraCities = new Set(cities.map(normalizeName)); // By nie zgłaszać miasta z notatki

  while ((peopleQueue.size > 0 || citiesQueue.size > 0) && !found) {
    // 3A. Sprawdź osoby
    for (const person of [...peopleQueue]) {
      if (checkedPeople.has(person)) continue;
      checkedPeople.add(person);
      peopleQueue.delete(person);
      console.log(`--- Query PEOPLE: ${person}`);
      const places = await queryPeople(person);
      for (const place of places) {
        const normPlace = normalizeName(place);
        if (!checkedCities.has(normPlace) && !citiesQueue.has(normPlace)) {
          citiesQueue.add(normPlace);
        }
      }
    }

    // 3B. Sprawdź miasta
    for (const city of [...citiesQueue]) {
      if (checkedCities.has(city)) continue;
      checkedCities.add(city);
      citiesQueue.delete(city);
      console.log(`--- Query PLACES: ${city}`);
      const persons = await queryPlaces(city);
      for (const p of persons) {
        const normPerson = normalizeName(p);
        if (!checkedPeople.has(normPerson) && !peopleQueue.has(normPerson)) {
          peopleQueue.add(normPerson);
        }
      }
      // Czy widziano BARBARĘ?
      if (persons.includes("BARBARA") && !knownBarbaraCities.has(city)) {
        found = true;
        foundCity = city;
        console.log(`Znaleziono Barbarę w: ${city}`);
        break;
      }
    }
  }

  // --- Raport ---
  if (found && foundCity) {
    const res = await sendReport(foundCity);
    console.log("Odpowiedź /report:", res);
    if (res.message && res.message.includes("FLG")) {
      console.log("SEKRETNA FLAGA:", res.message);
    }
  } else {
    console.log("Nie udało się znaleźć miasta pobytu Barbary.");
  }
}

main().catch(console.error);
