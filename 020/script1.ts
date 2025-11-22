import * as dotenv from "dotenv";

import { Canvas, CanvasRenderingContext2D, createCanvas } from 'canvas';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';

import { OpenAI } from "openai";
import axios from "axios";
import fs from 'fs';
import path from 'path';
import pdf from 'pdf-parse';

// Patch the global object for pdfjs-dist compatibility
(global as any).Canvas = Canvas;
(global as any).CanvasRenderingContext2D = CanvasRenderingContext2D;

// Load environment variables from .env file
dotenv.config();

// =============================================================================
// CONFIGURATION
// =============================================================================

// API keys are loaded from .env and asserted as non-null.
// The '!' tells TypeScript to assume these variables are always available.
// The application will throw a runtime error if they are missing, which is a "fail-fast" approach.
const API_KEY = process.env.AI_DEVS_KEY!;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;

// Use a model that supports vision, like gpt-4o.
const OPENAI_MODEL = "gpt-4o";

const NOTEBOOK_URL = 'https://c3ntrala.ag3nts.org/dane/notatnik-rafala.pdf';
const QUESTIONS_URL = `https://c3ntrala.ag3nts.org/data/${API_KEY}/notes.json`;
const REPORT_URL = 'https://c3ntrala.ag3nts.org/report';

// Configure pdfjs-dist worker for server-side rendering.
GlobalWorkerOptions.workerSrc = `pdfjs-dist/build/pdf.worker.js`;

// Initialize OpenAI client.
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });


// =============================================================================
// HELPER CLASSES AND FUNCTIONS
// =============================================================================

/**
 * A custom canvas factory to integrate pdf.js with node-canvas.
 * This is necessary for rendering PDF pages to images on a Node.js server.
 */
class NodeCanvasFactory {
  create(width: number, height: number) {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");
    return { canvas, context };
  }

  reset(canvasAndContext: any, width: number, height: number) {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }

  destroy(canvasAndContext: any) {
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

/**
 * Fetches data from a URL.
 * @param url The URL to fetch data from.
 * @returns The data from the response.
 */
const fetchData = async <T>(url: string, responseType: 'json' | 'arraybuffer' = 'json'): Promise<T> => {
  try {
    console.log(`Fetching data from ${url}...`);
    const response = await axios.get(url, { responseType });
    console.log("Fetch successful.");
    return response.data;
  } catch (error) {
    console.error(`Error fetching from ${url}:`, (error as any).response?.data || (error as any).message);
    throw new Error(`Failed to fetch data from ${url}`);
  }
};

/**
 * Extracts text from a specific page of a PDF using OCR via a Vision LLM.
 * @param pdfBuffer The buffer containing the PDF data.
 * @param pageNumber The 1-based page number to extract.
 * @returns The text extracted from the image of the page.
 */
const ocrTextFromPdfPage = async (pdfBuffer: Buffer, pageNumber: number): Promise<string> => {
    console.log(`Performing OCR on page ${pageNumber}...`);

    const loadingTask = getDocument({ data: pdfBuffer });
    const doc = await loadingTask.promise;
    const page = await doc.getPage(pageNumber);

    const viewport = page.getViewport({ scale: 3.0 }); // Higher scale for better OCR quality
    const canvasFactory = new NodeCanvasFactory();
    const { canvas, context } = canvasFactory.create(viewport.width, viewport.height);

    const renderContext = { 
      canvasContext: context as any,
      viewport, 
      canvasFactory 
    };

    await page.render(renderContext).promise;
    const imageBuffer = (canvas as Canvas).toBuffer('image/png');
    const base64Image = imageBuffer.toString('base64');
    
    console.log("Page rendered to image, sending to Vision API...");

    const response = await openai.chat.completions.create({
        model: OPENAI_MODEL,
        messages: [{
            role: 'user',
            content: [
                {
                    type: 'text',
                    text: 'Extract all Polish text from this image of a handwritten notebook page. The text might be messy or contain errors. Pay close attention to details, including potentially split words.',
                },
                {
                    type: 'image_url',
                    image_url: { url: `data:image/png;base64,${base64Image}` },
                },
            ],
        }],
        max_tokens: 1024,
    });
    
    const extractedText = response.choices[0].message.content;
    if (!extractedText) throw new Error("Vision API returned no text.");

    console.log("OCR successful.");
    return extractedText;
};

/**
 * Processes the entire PDF notebook by combining standard text extraction with OCR.
 * @param pdfBuffer The buffer containing the PDF data.
 * @returns The full, combined text content of the notebook.
 */
const processNotebook = async (pdfBuffer: Buffer): Promise<string> => {
    console.log("Processing notebook PDF...");
    
    // 1. Extract text from pages 1-18 using standard text extraction
    console.log("Extracting text from pages 1-18...");
    const data = await pdf(pdfBuffer, { max: 18 });
    const textFromPages1to18 = data.text;
    
    // 2. Extract text from page 19 using OCR
    const textFromPage19 = await ocrTextFromPdfPage(pdfBuffer, 19);
    
    // 3. Combine all text into a single context
    const fullContext = `${textFromPages1to18}\n\n--- OCR of Page 19 ---\n${textFromPage19}`;
    
    console.log("Notebook processing complete.");
    return fullContext;
};

/**
 * Uses an LLM to answer a list of questions based on the provided context.
 * @param context The full text of the notebook.
 * @param questions An object containing the questions to answer.
 * @returns An object with the answers.
 */
const answerQuestionsWithLLM = async (context: string, questions: Record<string, string>): Promise<Record<string, string>> => {
    console.log("Answering questions using LLM...");
    const answers: Record<string, string> = {};

    const systemPrompt = `You are an expert analyst. Your task is to answer questions based *only* on the provided text from a notebook. Be concise and precise.
    
    **Analysis Guidelines:**
    - For date calculations: If the text mentions a date like "11 listopada 2024" and an event "jutro" (tomorrow), calculate the exact date in YYYY-MM-DD format.
    - For locations: A location might be misspelled due to OCR errors or split across lines.
    - Be aware that the author's mental state is unstable, which affects the writing.
    
    Here is the full text of the notebook:
    --- START OF NOTEBOOK CONTEXT ---
    ${context}
    --- END OF NOTEBOOK CONTEXT ---
    `;

    for (const key in questions) {
        const question = questions[key];
        console.log(`\nAnswering question ${key}: "${question}"`);
        
        const response = await openai.chat.completions.create({
            model: OPENAI_MODEL,
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: `Question: ${question}` }
            ],
            temperature: 0.0,
        });
        
        const answer = response.choices[0].message.content?.trim();
        if (!answer) throw new Error(`LLM returned an empty answer for question ${key}.`);

        console.log(`Answer: ${answer}`);
        answers[key] = answer;
    }
    
    console.log("\nAll questions answered.");
    return answers;
};

/**
 * Submits the final report to the central server.
 * @param answers The object containing the answers.
 */
const submitReport = async (answers: Record<string, string>) => {
  const payload = { task: "notes", apikey: API_KEY, answer: answers };

  try {
    console.log("Submitting final report...");
    console.log("Payload:", JSON.stringify(payload, null, 2));
    
    const response = await axios.post(REPORT_URL, payload, {
        headers: { 'Content-Type': 'application/json' }
    });
    
    console.log("Report submitted successfully!");
    console.log("Server response:", response.data);
  } catch (error) {
    console.error("Error submitting report:", (error as any).response?.data || (error as any).message);
  }
};

// =============================================================================
// MAIN EXECUTION LOGIC
// =============================================================================

const main = async () => {
  try {
    // 1. Fetch the questions and the notebook PDF
    const questions = await fetchData<Record<string, string>>(QUESTIONS_URL);
    const pdfBuffer = await fetchData<Buffer>(NOTEBOOK_URL, 'arraybuffer');
    
    // 2. Process the notebook to create a single text context
    const notebookContext = await processNotebook(pdfBuffer);
    
    // 3. Use the LLM to answer the questions based on the context
    const answers = await answerQuestionsWithLLM(notebookContext, questions);
    
    // 4. Submit the final report
    await submitReport(answers);
    
  } catch (error) {
    console.error("\nAn unexpected error occurred during the main process:", error);
    // Exit with an error code if the process fails
    process.exit(1);
  }
};

main();