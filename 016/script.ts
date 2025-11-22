import OpenAI from "openai";
import dotenv from "dotenv";
dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function generateBarbaraDescription(photoUrls: string[], hints?: string[]) {
  // Treść polecenia (możesz dodać hints jeśli chcesz)
  const userContent: any[] = [
    "Załączam zdjęcia Barbary. Opisz jej wygląd bardzo szczegółowo po polsku." +
    (hints && hints.length > 0 ? " Wskazówki: " + hints.join(" | ") : "")
  ];
  for (const url of photoUrls) {
    userContent.push({ type: "image_url", image_url: { url } });
  }

  // Finalna tablica messages — jako any, bo OpenAI v5.x typuje zbyt surowo
  const messages: any = [
    {
      role: "system",
      content: `Jesteś ekspertem od rysopisów osób na podstawie zdjęć. Opisz dokładnie wygląd osoby, która najczęściej występuje na załączonych zdjęciach.`
    },
    {
      role: "user",
      content: userContent
    }
  ];

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: messages as any, // wymuszenie zgodności typów
    max_tokens: 600,
    temperature: 0.3,
  });

  return response.choices?.[0]?.message?.content?.trim();
}

// Przykładowe użycie:
(async () => {
  const photos = [
    "https://centrala.ag3nts.org/dane/barbara/IMG_1443_FT12.PNG",
  ];
  // Opcjonalnie hints:
  const hints = [
    "Skup się na znakach szczególnych",
    "Coś jeszcze charakterystycznego ma w swoim wyglądzie Barbara?",
    "Jaki kolor włosów ma Barbara?"
  ];

  // UWAGA: jeśli chcesz dodać hints, wywołuj z dwoma argumentami, bo już działa!
  const opis = await generateBarbaraDescription(photos, hints);
  console.log('\n--- RYSOPIS BARBARY ---\n', opis);
})();
