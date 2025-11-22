import express, { NextFunction, Request, Response } from 'express'; // Added NextFunction

import OpenAI from 'openai';
import bodyParser from 'body-parser';
import dotenv from 'dotenv';
import fs from 'fs'; // Required if you want to run HTTPS locally directly
import https from 'https'; // For HTTPS, though ngrok/Azyl often handle this

dotenv.config();

const app = express();
const port = process.env.PORT || 3000; // Port, na którym serwer będzie nasłuchiwał

// Klucz API OpenAI - Pamiętaj, aby ustawić go w pliku .env
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

app.use(bodyParser.json());

// --- Definicja Mapy ---
// Współrzędne (y, x) lub (rząd, kolumna), gdzie (0,0) to lewy górny róg.
const mapData: string[][] = [
    ["Punkt startowy", "Trawa", "Drzewo", "Dom"],        // Rząd 0
    ["Trawa", "Wiatrak", "Trawa", "Trawa"],             // Rząd 1
    ["Trawa", "Trawa", "Skały", "Dwa drzewa"],          // Rząd 2
    ["Góry", "Góry", "Samochód", "Jaskinia"]            // Rząd 3
];

const mapDescriptionForLLM = `
Mapa terenu to siatka 4x4. Współrzędne są podawane jako (x, y), gdzie x to kolumna (od 0 do 3, od lewej do prawej), a y to rząd (od 0 do 3, od góry do dołu).
Start zawsze z pozycji (0,0).
Opis pól:
(0,0): Punkt startowy
(0,1): Trawa
(0,2): Drzewo
(0,3): Dom
(1,0): Trawa
(1,1): Wiatrak
(1,2): Trawa
(1,3): Trawa
(2,0): Trawa
(2,1): Trawa
(2,2): Skały
(2,3): Dwa drzewa
(3,0): Góry
(3,1): Góry
(3,2): Samochód
(3,3): Jaskinia
`;

// --- Endpoint Webhooka ---
// Added next: NextFunction to the handler signature
app.post('/webhook', async (req: any, res: any, next: any) => {
    console.log('Otrzymano żądanie:', req.body);
    const instruction: string = req.body.instruction;

    if (!instruction) {
        console.error('Brak instrukcji w żądaniu.');
        // Zgodnie z wytycznymi, zawsze zwracaj description, nawet przy błędzie
        return res.status(400).json({ description: "Błąd instrukcji" });
    }

    try {
        const systemPrompt = `Jesteś pilotem drona nawigującym po mapie 4x4. Startujesz zawsze z pozycji (0,0) (lewy górny róg). Twoim zadaniem jest określenie końcowych współrzędnych (x, y) drona po wykonaniu podanej instrukcji. Współrzędna x to kolumna (0-3, od lewej do prawej), y to rząd (0-3, od góry do dołu). Odpowiedz TYLKO w formacie JSON {"x": <numer_kolumny>, "y": <numer_rzędu>}. Upewnij się, że współrzędne mieszczą się w granicach mapy (0-3 dla x i 0-3 dla y).
Oto kontekstowy opis mapy (nie wpływa on na mechanikę ruchu, jedynie na zrozumienie terenu):
${mapDescriptionForLLM}`;

        const userPrompt = `Instrukcja lotu: "${instruction}"`;

        console.log('Wysyłanie zapytania do LLM...');
        const completion = await openai.chat.completions.create({
            model: "gpt-4o", // lub "gpt-3.5-turbo" dla szybszych, potencjalnie mniej dokładnych odpowiedzi
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt }
            ],
            response_format: { type: "json_object" }, // Prosimy o odpowiedź w formacie JSON
            temperature: 0.1, // Niska temperatura dla bardziej deterministycznych odpowiedzi
        });

        const llmResponse = completion.choices[0]?.message?.content;
        console.log('Odpowiedź LLM:', llmResponse);

        if (!llmResponse) {
            console.error('LLM nie zwrócił odpowiedzi.');
            return res.status(500).json({ description: "Błąd LLM" });
        }

        let coordinates: { x: number; y: number };
        try {
            coordinates = JSON.parse(llmResponse);
        } catch (parseError) {
            console.error('Błąd parsowania odpowiedzi LLM:', parseError, "\nOdpowiedź LLM:", llmResponse);
            // Spróbujmy wyciągnąć JSON, jeśli jest osadzony w tekście
            // Zmieniono regex z /{.*}/s na /{[\s\S]*}/ aby uniknąć błędu TS1501
            const jsonMatch = llmResponse.match(/{[\s\S]*}/);
            if (jsonMatch && jsonMatch[0]) {
                try {
                    coordinates = JSON.parse(jsonMatch[0]);
                     console.log('Pomyślnie sparsowano JSON z odpowiedzi LLM po dopasowaniu.');
                } catch (nestedParseError) {
                    console.error('Ponowny błąd parsowania odpowiedzi LLM:', nestedParseError);
                    return res.status(500).json({ description: "Błąd formatu LLM" });
                }
            } else {
                 return res.status(500).json({ description: "Błąd formatu LLM" });
            }
        }


        const { x, y } = coordinates;

        // Walidacja współrzędnych
        if (typeof x !== 'number' || typeof y !== 'number' ||
            x < 0 || x > 3 || y < 0 || y > 3) {
            console.error('Nieprawidłowe współrzędne od LLM:', coordinates);
            return res.status(500).json({ description: "Błąd współrzędnych" });
        }

        const description = mapData[y][x];
        console.log(`Końcowa pozycja: (${x},${y}), Opis: ${description}`);

        // Centrala oczekuje statusu 200 OK
        // Odpowiedź musi zawierać klucz "description"
        return res.status(200).json({ description: description });

    } catch (error: any) {
        console.error('Wystąpił błąd podczas przetwarzania żądania:', error.message);
        if (error.response) {
            console.error('Szczegóły błędu od OpenAI:', error.response.data);
        }
        // Jeśli używamy `next` w sygnaturze, można by go użyć do przekazania błędu do globalnego error handlera Express:
        // next(error);
        // Ale ponieważ i tak wysyłamy odpowiedź JSON, obecne zachowanie jest OK.
        return res.status(500).json({ description: "Błąd serwera" });
    }
});

// --- Uruchomienie serwera ---

// Opcjonalnie: Uruchomienie serwera HTTPS lokalnie (wymaga certyfikatów)
// Jeśli używasz ngrok lub Azyl, one zapewnią HTTPS, więc ten fragment nie jest konieczny.
const useLocalHttps = false; // Zmień na true, jeśli masz lokalne certyfikaty

if (useLocalHttps) {
    // Wymaga posiadania plików 'key.pem' i 'cert.pem' w głównym katalogu projektu
    // Możesz je wygenerować np. za pomocą mkcert
    try {
        const privateKey = fs.readFileSync('key.pem', 'utf8');
        const certificate = fs.readFileSync('cert.pem', 'utf8');
        const credentials = { key: privateKey, cert: certificate };
        const httpsServer = https.createServer(credentials, app);
        httpsServer.listen(port, () => {
            console.log(`Serwer HTTPS nasłuchuje na https://localhost:${port}/webhook`);
        });
    } catch (err) {
        console.error('Błąd podczas uruchamiania serwera HTTPS. Upewnij się, że masz pliki key.pem i cert.pem.', err);
        console.log('Uruchamiam serwer HTTP zamiast tego...');
        app.listen(port, () => {
            console.log(`Serwer HTTP nasłuchuje na http://localhost:${port}/webhook`);
            console.log('PAMIĘTAJ: Centrala wymaga HTTPS. Użyj ngrok lub Azylu, aby wystawić ten endpoint.');
        });
    }
} else {
    // Uruchomienie standardowego serwera HTTP
    app.listen(port, () => {
        console.log(`Serwer HTTP nasłuchuje na http://localhost:${port}/webhook`);
        console.log('PAMIĘTAJ: Centrala wymaga HTTPS. Użyj ngrok, Azylu lub innego narzędzia do wystawienia tego endpointu przez HTTPS.');
    });
}