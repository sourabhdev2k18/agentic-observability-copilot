// file: app/api/copilot-chat/route.ts
import { NextRequest, NextResponse } from 'next/server';
import logger from '@/utils/logger';

// --- Main API Handler for Centralized Chat ---
export async function POST(request: NextRequest) {
  try {
    const { tool, query, history = [] } = await request.json();
    if (!tool || !query) {
      return NextResponse.json({ error: 'Tool and query are required.' }, { status: 400 });
    }

    // This map determines which dedicated API to call for each tool.
    const toolApiMap: { [key: string]: string } = {
        'mcp-cloudwatch': '/api/mcp-cloudwatch/query',
        'mcp-kubernetes': '/api/mcp-kubernetes/query',
        // Add other MCP tools here in the future
    };

    const targetApiUrl = toolApiMap[tool];

    if (!targetApiUrl) {
        throw new Error(`The selected tool "${tool}" is not a supported chat agent.`);
    }

    // Get the base URL of the current deployment to make an internal fetch call.
    const host = request.headers.get('host');
    const protocol = 'http'; 
    //const protocol = process.env.NODE_ENV === 'production' ? 'https' : 'http';
    const baseUrl = `${protocol}://${host}`;

    // Forward the query to the dedicated API endpoint.
    const response = await fetch(`${baseUrl}${targetApiUrl}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, history }), // Forward the original query and history
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || `Request to ${targetApiUrl} failed.`);
    }

    // Return the result from the dedicated API directly to the client.
    return NextResponse.json({ result: data.result });

  } catch (error: any) {
    logger.error({ err: error }, 'Error in Copilot Chat API route.');
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
