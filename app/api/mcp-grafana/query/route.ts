// file: app/api/mcp-grafana/query/route.ts

import { NextResponse } from 'next/server';
import { createClient } from 'redis';
import { GoogleGenAI, FunctionCallingConfigMode, mcpToTool } from '@google/genai';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import logger from '@/utils/logger';
import path from 'path';

const redis = createClient({ url: process.env.REDIS_URL });

async function ensureRedisConnection() {
  if (!redis.isOpen) {
    await redis.connect();
  }
}

const SETTINGS_KEY = 'app_tool_configurations';

export async function POST(request: Request) {
  try {
    const { query } = await request.json();
    if (!query) {
      return NextResponse.json({ error: 'Query is required.' }, { status: 400 });
    }

    // 1. Fetch the saved Grafana credentials from Redis
    await ensureRedisConnection();
    const settingsString = await redis.get(SETTINGS_KEY);
    if (!settingsString) throw new Error('Grafana settings not found in database.');
    
    const settings: any = JSON.parse(settingsString);
    const grafanaConfig = settings.configs?.['mcp-grafana'];

    if (!grafanaConfig?.GRAFANA_URL || !grafanaConfig?.GRAFANA_API_KEY) {
      throw new Error('Grafana URL or API Key is not configured in settings.');
    }

    const MODEL = process.env.GEMINI_LLM_MODEL || 'gemini-2.5-flash';

    // 2. Initialize the AI and MCP client
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
    if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set.");

    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    const serverExecutablePath = path.join(process.env.HOME || '', 'go', 'bin', 'mcp-grafana');

    const serverParams = new StdioClientTransport({
      command: serverExecutablePath,
      args: ['-debug'],
      env: {
        ...process.env,
        GRAFANA_URL: grafanaConfig.GRAFANA_URL,
        GRAFANA_API_KEY: grafanaConfig.GRAFANA_API_KEY,
      }
    });

    const client = new Client({ name: 'grafana-client', version: '1.0.0' });
    await client.connect(serverParams);

    // 3. Create a tool from the MCP client and initialize the Gemini model
    const tool = mcpToTool(client);

    logger.info({ query }, "Sending query to Grafana agent...");

      const response = await ai.models.generateContent({
        model: MODEL,
        contents: [{ role: 'user', parts: [{ text: query }] }],
        config: {
          tools: [tool],
          // @ts-expect-error
          functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO }
        }
      });

    await client.close();
    const resultText = response.text;
    logger.info("Successfully received result from Grafana agent.");

    return NextResponse.json({ result: resultText });

  } catch (error: any) {
    logger.error({ err: error }, 'Error in MCP Grafana query route.');
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
