import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";

import FormData from "form-data";
import axios from "axios";

dotenv.config();

// ======= USTAWIENIA =======
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

// Ścieżki do plików (możesz podać je ręcznie lub dynamicznie)
const imagePaths = [
  path.resolve(__dirname, "./mapa/map1.png"),
  path.resolve(__dirname, "./mapa/map2.png"),
  path.resolve(__dirname, "./mapa/map3.png"),
  path.resolve(__dirname, "./mapa/map4.png"),
];

// ======= PRZYGOTOWANIE PROMPTU =======
const systemPrompt = `
Jesteś ekspertem w rozpoznawaniu miast na podstawie fragmentów map.
Twoim zadaniem jest przeanalizowanie czterech obrazów przedstawiających fragmenty mapy miasta w Polsce.
Pamiętaj: jeden z fragmentów może być błędny i pochodzić z innego miasta.

Twoje zadania:
1. Rozpoznaj nazwy ulic, charakterystyczne miejsca (np. cmentarz ewangelicko-augsburski, sklepy Lewiatan, Żabka), układ urbanistyczny oraz inne obiekty widoczne na mapie.
2. Porównaj układ tych ulic z miastami w Polsce.
3. Jeśli któryś fragment wydaje się nie pasować, wskaż, który i dlaczego.
4. Wypisz **dokładnie trzy najbardziej prawdopodobne miasta** (FLAGA), z których mogą pochodzić pasujące fragmenty (samą nazwę miasta, po przecinku, bez żadnych dodatkowych słów, liczb ani wyjaśnień).
`;

const userPrompt = `
Załączam cztery obrazy fragmentów mapy. 
Określ, z jakiego polskiego miasta pochodzą te fragmenty, zgodnie z instrukcją powyżej.
Pamiętaj, że jeden z nich może pochodzić z innego miasta.
**Podaj dokładnie trzy najbardziej prawdopodobne miasta jako odpowiedź, tylko nazwy, po przecinku, bez żadnych innych słów ani wyjaśnień.**
`;

// ======= PRZYGOTOWANIE ŻĄDANIA =======
async function main() {
  const files = imagePaths.map((imgPath) => ({
    content: fs.readFileSync(imgPath).toString("base64"),
    name: path.basename(imgPath),
  }));

  // Przygotuj strukturę "content" dla GPT-4o Vision
  const imageContents = files.map((file, idx) => ({
    type: "image_url",
    image_url: { url: `data:image/png;base64,${file.content}` },
  }));

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: [userPrompt, ...imageContents] },
  ];

  // Wyślij żądanie do OpenAI API
  const response = await axios.post(
    OPENAI_API_URL,
    {
      model: "gpt-4.1", // GPT-4o obsługuje wizję
      messages,
      max_tokens: 100,
      temperature: 0.2,
    },
    {
      headers: {
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
    }
  );

  // Odbierz i wyświetl odpowiedź
  let answer = response.data.choices[0].message.content.trim();
  answer = answer.replace(/\n/g, ""); // usuń nowe linie
  let cities = answer.split(",").map((s: string) => s.trim());
  if (cities.length > 1) cities = cities.slice(0, 1);
  if (cities.length < 3) {
    //console.warn("Uwaga: odpowiedź zawiera mniej niż 3 miasta");
  }
  console.log("Znalezione miasta:", cities.join(", "));
}

main().catch((err) => {
  console.error(err.response?.data || err.message || err);
});