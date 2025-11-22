import * as dotenv from "dotenv";

import OpenAI from "openai";
import axios from "axios";

// For OpenAI DALL-E API

dotenv.config();

// --- Configuration ---
const API_BASE_URL = "https://c3ntrala.ag3nts.org";
const C3NTRALA_API_KEY = process.env.AI_DEVS_KEY || "";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const TASK_NAME = "robotid";

// --- OpenAI Client Initialization ---
let openai: OpenAI | undefined = undefined;
if (OPENAI_API_KEY) {
  openai = new OpenAI({
    apiKey: OPENAI_API_KEY,
  });
} else {
  console.warn(
    "OPENAI_API_KEY is not set. Image generation will be skipped."
  );
}

// --- Interfaces (based on the OpenAPI specification and common usage) ---
interface RobotDescriptionResponse {
  description: string;
}

interface ReportRequestBody {
  task: string;
  apikey: string;
  answer: string;
}

interface ReportResponse {
  code: number;
  message: string;
  note?: string;
  hint?: string;
}

// --- API Functions ---

/**
 * Fetches the robot description from the c3ntrala API.
 * @param apiKey Your c3ntrala API key.
 * @returns Promise<string> The robot description.
 */
async function getRobotDescription(apiKey: string): Promise<string> {
  const url = `${API_BASE_URL}/data/${apiKey}/robotid.json`;
  console.log(`Fetching robot description from: ${url}`);
  try {
    const { data } = await axios.get<RobotDescriptionResponse>(url);
    if (!data || typeof data.description !== "string") {
      throw new Error("Invalid response format for robot description.");
    }
    console.log("Successfully fetched robot description:", data.description);
    return data.description;
  } catch (error: any) {
    if (error.response) {
      console.error(
        `Failed to fetch robot description: ${error.response.status} ${error.response.statusText} - ${error.response.data}`
      );
    } else {
      console.error("Error in getRobotDescription:", error.message);
    }
    throw error;
  }
}

/**
 * Generates an image based on the description using OpenAI DALL-E 3.
 * @param description The description of the robot.
 * @returns Promise<string> The URL of the generated image.
 */
async function generateRobotImage(description: string): Promise<string> {
  if (!openai) {
    console.error(
      "OpenAI client is not initialized. Skipping image generation."
    );
    // Fallback to a placeholder if OpenAI is not configured
    return `https://example.com/placeholder-image-for-description.png?text=${encodeURIComponent(
      description.substring(0, 50)
    )}`;
  }

  console.log(
    `Generating image with DALL-E 3 for description: "${description}"`
  );

  // Użyj pobranego opisu zamiast stałego prompta!
  const prompt = description;

  try {
    const response = await openai.images.generate({
      model: "dall-e-3",
      prompt: prompt,
      n: 1, // Number of images to generate
      size: "1024x1024", // Required size
      response_format: "url", // We need the URL directly
    });

    if (
      response.data &&
      response.data.length > 0 &&
      response.data[0].url
    ) {
      const imageUrl = response.data[0].url;
      console.log(`Successfully generated image. Image URL: ${imageUrl}`);
      if (response.data[0].revised_prompt) {
        console.log(
          `Revised DALL-E prompt: "${response.data[0].revised_prompt}"`
        );
      }
      return imageUrl;
    } else {
      // Log the full response for debugging if data is not as expected
      console.error(
        "Image generation failed or no URL was returned. Full response:",
        JSON.stringify(response, null, 2)
      );
      throw new Error(
        "Image generation failed or no URL was returned by DALL-E."
      );
    }
  } catch (error: any) {
    console.error("Error calling OpenAI DALL-E API:", error);
    if (error instanceof OpenAI.APIError) {
      console.error("OpenAI API Error Details:", {
        status: error.status,
        message: error.message,
        code: error.code,
        type: error.type,
      });
    }
    throw error;
  }
}

/**
 * Submits the generated image URL to the c3ntrala /report endpoint.
 * @param apiKey Your c3ntrala API key.
 * @param taskName The name of the task (e.g., "robotid").
 * @param imageUrl The URL of the generated image.
 * @returns Promise<ReportResponse> The response from the report endpoint.
 */
async function submitReport(
  apiKey: string,
  taskName: string,
  imageUrl: string
): Promise<ReportResponse> {
  const url = `${API_BASE_URL}/report`;
  const payload: ReportRequestBody = {
    task: taskName,
    apikey: apiKey,
    answer: imageUrl,
  };
  console.log(
    `Submitting report to: ${url} with payload:`,
    JSON.stringify(payload, null, 2)
  );

  try {
    const { data } = await axios.post<ReportResponse>(url, payload, {
      headers: {
        "Content-Type": "application/json",
      },
    });

    console.log(
      "Successfully submitted report. Server response:",
      JSON.stringify(data, null, 2)
    );
    return data;
  } catch (error: any) {
    if (error.response) {
      console.error(
        `Failed to submit report. Status: ${error.response.status} ${error.response.statusText}. Response body:`,
        JSON.stringify(error.response.data, null, 2)
      );
    } else {
      console.error("Error in submitReport:", error.message);
    }
    throw error;
  }
}

/**
 * Main function to orchestrate the robot ID task.
 */
async function main() {
  if (!C3NTRALA_API_KEY) {
    console.error(
      "C3NTRALA_API_KEY (AI_DEVS_KEY) is not set in environment variables. Exiting."
    );
    return;
  }
  if (!OPENAI_API_KEY && !openai) {
    console.warn(
      "OPENAI_API_KEY is not set. The script will attempt to use a placeholder image URL if image generation is needed."
    );
    // Depending on strictness, you might want to exit here if actual image generation is mandatory.
  }

  try {
    // 1. Pobierz opis robota
    const description = await getRobotDescription(C3NTRALA_API_KEY);

    // 2. Wygeneruj obraz robota
    const imageUrl = await generateRobotImage(description);

    // 3. Wyślij URL grafiki do Centrali
    const reportResult = await submitReport(
      C3NTRALA_API_KEY,
      TASK_NAME,
      imageUrl
    );
    console.log("\n--- Task Summary ---");
    console.log("Robot Description:", description);
    console.log("Generated Image URL:", imageUrl);
    console.log("Report Submission Result:", reportResult);

    if (
      reportResult.code === 0 &&
      reportResult.message &&
      reportResult.message.includes("FLG")
    ) {
      console.log("\n!!! Flag found !!!");
      console.log(reportResult.message);
    } else if (reportResult.code !== 0) {
      console.warn("\nReport submitted, but check for issues:");
      console.warn(
        `Code: ${reportResult.code}, Message: ${reportResult.message}`
      );
      if (reportResult.note) console.warn(`Note: ${reportResult.note}`);
      if (reportResult.hint) console.warn(`Hint: ${reportResult.hint}`);
    }
  } catch (error: any) {
    console.error("\n--- An error occurred during the overall process: ---");
    if (error instanceof Error) {
      console.error("Error Type:", error.name);
      console.error("Error Message:", error.message);
      if (error.stack) console.error("Stack Trace:", error.stack);
    } else {
      console.error("Unknown Error:", error);
    }
  }
}

// --- Run the main function ---
main();
