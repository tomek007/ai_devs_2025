import { google, sheets_v4 } from "googleapis"; // For Google Sheets

import { JWT } from "google-auth-library"; // For Google authentication
import OpenAI from "openai";
import advancedFormat from "dayjs/plugin/advancedFormat";
import axios from "axios";
import dayjs from "dayjs";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import unzipper from "unzipper";

dayjs.extend(advancedFormat);

dotenv.config();

const ZIP_URL = "https://c3ntrala.ag3nts.org/dane/pliki_z_fabryki.zip";
const ZIP_DIR = "./009";
const ZIP_PATH = path.join(ZIP_DIR, "pliki_z_fabryki.zip");
const DATA_DIR = path.join(ZIP_DIR, "pliki_z_fabryki_unpacked");

const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const GOOGLE_SERVICE_ACCOUNT_KEY_PATH = path.join(
  ZIP_DIR,
  "studied-temple-101614-dfb179e02af7.json"
);
const SPREADSHEET_ID = "1MMadR3WVaqPVJDIPW2OIS-6tJeh5vUYbYowBOhzUqBw"; // Your Spreadsheet ID
const SHEET_NAME = "Sheet1"; // Default sheet name, change if yours is different

const openai = new OpenAI({
  apiKey: OPENAI_API_KEY,
});

// --- Google Sheets Authentication ---
async function getSheetsClient(): Promise<sheets_v4.Sheets> {
  if (!GOOGLE_SERVICE_ACCOUNT_KEY_PATH) {
    throw new Error(
      "Ścieżka do klucza konta serwisowego Google (GOOGLE_SERVICE_ACCOUNT_KEY_PATH) nie jest ustawiona."
    );
  }
  if (!fs.existsSync(GOOGLE_SERVICE_ACCOUNT_KEY_PATH)) {
    throw new Error(
      `Plik klucza konta serwisowego Google nie znaleziony pod ścieżką: ${GOOGLE_SERVICE_ACCOUNT_KEY_PATH}`
    );
  }

  const auth = new JWT({
    keyFile: GOOGLE_SERVICE_ACCOUNT_KEY_PATH,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"], // Scope for reading and writing sheets
  });

  await auth.authorize(); // Authorize the client

  return google.sheets({ version: "v4", auth });
}

// --- Google Sheets Header Logic ---
async function getSheetIdByName(
  client: sheets_v4.Sheets,
  spreadsheetId: string,
  sheetName: string
): Promise<number> {
  const res = await client.spreadsheets.get({ spreadsheetId });
  const sheet = res.data.sheets?.find(
    (s) => s.properties?.title === sheetName
  );
  if (!sheet || sheet.properties?.sheetId === undefined) {
    throw new Error(`Sheet with name '${sheetName}' not found`);
  }
  return sheet.properties.sheetId!;
}

async function ensureSheetHeader(
  client: sheets_v4.Sheets,
  spreadsheetId: string,
  sheetName: string
): Promise<void> {
  const headerRangeA1Notation = `${sheetName}!A1:C1`;
  const expectedHeader = ["File name", "Content", "Date"];
  try {
    const res = await client.spreadsheets.values.get({
      spreadsheetId,
      range: headerRangeA1Notation,
    });
    const firstRow = res.data.values?.[0] || [];
    const headerMatches =
      firstRow.length === expectedHeader.length &&
      firstRow.every((val, idx) => val === expectedHeader[idx]);

    if (!headerMatches) {
      // Set the header row text if it doesn't match or is missing
      await client.spreadsheets.values.update({
        spreadsheetId,
        range: headerRangeA1Notation,
        valueInputOption: "RAW",
        requestBody: { values: [expectedHeader] },
      });
      console.log("Nagłówek arkusza został ustawiony/zaktualizowany.");
    } else {
      console.log("Tekst nagłówka arkusza już istnieje i jest poprawny.");
    }

    // Apply formatting (bold and color) to the header cells
    const sheetId = await getSheetIdByName(client, spreadsheetId, sheetName);

    const requests: sheets_v4.Schema$Request[] = [
      // Format "File name" - A1 (Blue)
      {
        updateCells: {
          rows: [
            {
              values: [
                {
                  userEnteredFormat: {
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 0.0, green: 0.0, blue: 1.0 }, // Blue
                    },
                  },
                },
              ],
            },
          ],
          fields: "userEnteredFormat.textFormat(bold,foregroundColor)",
          range: {
            sheetId: sheetId,
            startRowIndex: 0, // First row
            endRowIndex: 1,   // Exclusive end
            startColumnIndex: 0, // Column A
            endColumnIndex: 1,   // Exclusive end
          },
        },
      },
      // Format "Content" - B1 (Green)
      {
        updateCells: {
          rows: [
            {
              values: [
                {
                  userEnteredFormat: {
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 0.0, green: 0.5, blue: 0.0 }, // Green
                    },
                  },
                },
              ],
            },
          ],
          fields: "userEnteredFormat.textFormat(bold,foregroundColor)",
          range: {
            sheetId: sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 1, // Column B
            endColumnIndex: 2,
          },
        },
      },
      // Format "Date" - C1 (Dark Orange)
      {
        updateCells: {
          rows: [
            {
              values: [
                {
                  userEnteredFormat: {
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 1.0, green: 0.55, blue: 0.0 }, // Dark Orange
                    },
                  },
                },
              ],
            },
          ],
          fields: "userEnteredFormat.textFormat(bold,foregroundColor)",
          range: {
            sheetId: sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 2, // Column C
            endColumnIndex: 3,
          },
        },
      },
    ];

    await client.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests },
    });
    console.log("Nagłówek arkusza został sformatowany (pogrubienie i kolory).");
  } catch (error) {
    console.error("Błąd podczas sprawdzania/ustawiania/formatowania nagłówka arkusza:", error);
    throw error;
  }
}

async function appendToSheet(
  client: sheets_v4.Sheets,
  spreadsheetId: string,
  sheetName: string,
  fileName: string,
  content: string,
  date: string
): Promise<void> {
  const range = `${sheetName}!A:C`; // Append to columns A, B, C
  const values = [[fileName, content, date]];

  try {
    const appendResponse = await client.spreadsheets.values.append({ // Capture the response
      spreadsheetId: spreadsheetId,
      range: range,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: values,
      },
    });
    console.log(
      `Pomyślnie dodano dane dla pliku ${fileName} do arkusza Google.`
    );

    // Ensure the newly appended row(s) are not bold and text color is black
    if (appendResponse.data.updates && appendResponse.data.updates.updatedRange && appendResponse.data.updates.updatedRows && appendResponse.data.updates.updatedRows > 0) {
      const updatedRangeA1 = appendResponse.data.updates.updatedRange; 
      const updatedRowsCount = appendResponse.data.updates.updatedRows;

      const rangeParts = updatedRangeA1.split('!'); 
      if (rangeParts.length === 2) {
          const cellsA1 = rangeParts[1]; 
          const startCellA1 = cellsA1.split(':')[0]; 
          const rowMatch = startCellA1.match(/[A-Z]+(\d+)/); 

          if (rowMatch && rowMatch[1]) {
              const startRowNumber = parseInt(rowMatch[1], 10); 
              const startRowIndex = startRowNumber - 1; 

              if (startRowIndex > 0) { // Only apply if it's not the header row
                  const sheetId = await getSheetIdByName(client, spreadsheetId, sheetName);
                  await client.spreadsheets.batchUpdate({
                      spreadsheetId,
                      requestBody: {
                          requests: [
                              {
                                  repeatCell: {
                                      range: {
                                          sheetId: sheetId,
                                          startRowIndex: startRowIndex,
                                          endRowIndex: startRowIndex + updatedRowsCount,
                                          startColumnIndex: 0, 
                                          endColumnIndex: 3,   
                                      },
                                      cell: {
                                          userEnteredFormat: {
                                              textFormat: {
                                                  bold: false, // Set bold to false
                                                  foregroundColor: { red: 0.0, green: 0.0, blue: 0.0 }, // Set text to black
                                              },
                                          },
                                      },
                                      // Update both bold status and foreground color
                                      fields: "userEnteredFormat.textFormat(bold,foregroundColor)", 
                                  },
                              },
                          ],
                      },
                  });
                  console.log(`Formatowanie (brak pogrubienia, czarny tekst) zastosowane dla zakresu: ${updatedRangeA1}`);
              }
          } else {
              console.warn(`Nie udało się przetworzyć numeru wiersza z: ${startCellA1} (zakres: ${updatedRangeA1})`);
          }
      } else {
          console.warn(`Nie udało się przetworzyć zakresu z API: ${updatedRangeA1}`);
      }
    }

  } catch (error) {
    console.error(
      `Błąd podczas dodawania danych dla pliku ${fileName} do arkusza Google:`,
      error
    );
    // Consider more robust error handling or retry mechanisms if needed
  }
}


// --- File Processing Functions (largely unchanged) ---
async function downloadFile(url: string, outputPath: string): Promise<void> {
  console.log(`Pobieranie ${url} do ${outputPath}...`);
  const dirname = path.dirname(outputPath);
  if (!fs.existsSync(dirname)) {
    fs.mkdirSync(dirname, { recursive: true });
  }
  const response = await axios({
    method: "GET",
    url: url,
    responseType: "stream",
  });
  const writer = fs.createWriteStream(outputPath);
  response.data.pipe(writer);
  return new Promise((resolve, reject) => {
    writer.on("finish", resolve);
    writer.on("error", reject);
  });
}

async function unzipIfNeeded() {
  if (fs.existsSync(DATA_DIR) && fs.readdirSync(DATA_DIR).length > 0) {
    console.log("Katalog z plikami już istnieje, pomijam rozpakowanie ZIP.");
    return;
  }
  if (!fs.existsSync(ZIP_PATH)) {
    await downloadFile(ZIP_URL, ZIP_PATH);
  } else {
    console.log("Plik ZIP już istnieje lokalnie.");
  }
  console.log(`Rozpakowuję ${ZIP_PATH} ...`);
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  try {
    await fs
      .createReadStream(ZIP_PATH)
      .pipe(unzipper.Extract({ path: DATA_DIR }))
      .promise();
    console.log("Rozpakowano do:", DATA_DIR);
  } catch (error) {
    console.error("Błąd podczas rozpakowywania:", error);
    throw error;
  }
}

function getAllFiles(dir: string): string[] {
  let res: string[] = [];
  const entries = fs.readdirSync(dir);
  for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    if (fs.statSync(fullPath).isDirectory()) {
      res = res.concat(getAllFiles(fullPath));
    } else {
      res.push(path.relative(DATA_DIR, fullPath));
    }
  }
  return res;
}

async function transcribeMp3(mp3Path: string): Promise<string> {
  const file = fs.createReadStream(mp3Path);
  const resp = await openai.audio.transcriptions.create({
    file: file as any, // Type assertion for fs.ReadStream
    model: "whisper-1",
    language: "pl",
  });
  return resp.text;
}

async function ocrImageWithOpenAI(pngPath: string): Promise<string> {
  console.log(`Rozpoczynam OCR obrazu ${pngPath} za pomocą OpenAI...`);
  try {
    const imageBuffer = fs.readFileSync(pngPath);
    const base64Image = imageBuffer.toString("base64");
    const dataUrl = `data:image/png;base64,${base64Image}`;
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract all text from this image. The text is expected to be in Polish. Provide only the extracted text.",
            },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      max_tokens: 1500,
    });
    const extractedText = response.choices[0]?.message?.content;
    if (extractedText) {
      console.log(
        `Tekst wyekstrahowany z ${pngPath} (fragment): ${extractedText.substring(
          0,
          100
        )}...`
      );
      return extractedText;
    } else {
      console.warn(
        `Nie udało się wyekstrahować tekstu z ${pngPath} za pomocą OpenAI lub tekst jest pusty.`
      );
      return "";
    }
  } catch (error) {
    console.error(
      `Błąd podczas OCR obrazu ${pngPath} za pomocą OpenAI:`,
      error
    );
    throw error;
  }
}

// --- Main Application Logic ---
async function main() {
  if (!OPENAI_API_KEY) {
    console.error("Brak klucza OPENAI_API_KEY w zmiennych środowiskowych.");
    return;
  }
  if (!GOOGLE_SERVICE_ACCOUNT_KEY_PATH) {
    console.error(
      "Brak ścieżki do klucza konta serwisowego Google (GOOGLE_SERVICE_ACCOUNT_KEY_PATH) w zmiennych środowiskowych."
    );
    return;
  }

  let sheetsClient: sheets_v4.Sheets;
  try {
    sheetsClient = await getSheetsClient();
    console.log("Pomyślnie uwierzytelniono z Google Sheets API.");
    // Ensure header is present and correctly formatted
    await ensureSheetHeader(sheetsClient, SPREADSHEET_ID, SHEET_NAME);
  } catch (error) {
    console.error("Nie udało się uwierzytelnić z Google Sheets API:", error);
    return; // Exit if authentication fails
  }

  await unzipIfNeeded();

  const allRelativeFiles = getAllFiles(DATA_DIR);
  const skipFiles = [
    "weapons_tests.zip",
    "2024-11-12_report-99",
  ];

  for (const f of allRelativeFiles) {
    const normalizedF = f.replace(/\\/g, "/");

    if (
      skipFiles.includes(normalizedF) ||
      normalizedF.startsWith("facts/") ||
      normalizedF === "facts"
    ) {
      console.log(`Pomijanie pliku/katalogu: ${normalizedF}`);
      continue;
    }

    const ext = path.extname(normalizedF).toLowerCase();
    const absPath = path.join(DATA_DIR, normalizedF);
    const fileBasename = path.basename(normalizedF);

    try {
      let textContent: string | null = null;
      console.log(`Przetwarzanie pliku: ${normalizedF}`);

      if (ext === ".txt") {
        textContent = fs.readFileSync(absPath, "utf8");
      } else if (ext === ".mp3") {
        textContent = await transcribeMp3(absPath);
      } else if (ext === ".png") {
        textContent = await ocrImageWithOpenAI(absPath);
      } else {
        console.log(`Pominięto nieobsługiwany typ pliku: ${normalizedF}`);
        continue;
      }

      if (textContent !== null && textContent.trim() !== "") {
        const currentDate = dayjs().format("MM/DD/YYYY hh:mm A");
        await appendToSheet(
          sheetsClient,
          SPREADSHEET_ID,
          SHEET_NAME,
          fileBasename,
          textContent,
          currentDate
        );
      } else {
        console.log(
          `Brak treści do zapisania dla pliku ${fileBasename} lub treść pusta.`
        );
      }
    } catch (e: any) {
      console.error(
        `Błąd podczas przetwarzania pliku ${normalizedF}:`,
        e.message
      );
    }
  }

  console.log(
    "Zakończono przetwarzanie wszystkich plików. Dane powinny znajdować się w arkuszu Google."
  );
}

main().catch((error) => {
  console.error("Krytyczny błąd w funkcji main:", error);
});