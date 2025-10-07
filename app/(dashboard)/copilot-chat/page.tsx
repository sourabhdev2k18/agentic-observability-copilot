import { createClient } from 'redis';
import { getVendorList } from '@/utils/envUtils';
import { TOOL_CONFIGS } from '@/constants/tools';
import ChatClient from './ChatClient';
export const dynamic = 'force-dynamic';

export default async function CopilotChatPage() {
  // Fetch settings from Redis to find which tools are configured
  const redis = createClient({ url: process.env.REDIS_URL });
  await redis.connect();
  const settingsString = await redis.get('app_tool_configurations');
  await redis.disconnect();

  const settings = settingsString ? JSON.parse(settingsString) : { configs: {} };
  const savedConfigs = settings.configs || {};

  const allPossibleVendors = getVendorList();

  // Filter for only configured tools that are interactive MCP agents
  const configuredTools = allPossibleVendors
    .filter(vendor => {
      if (vendor.type !== 'mcp') return false; // Only include MCP tools in the chat

      const savedConfig = savedConfigs[vendor.key];
      if (!savedConfig) return false;

      const toolDefinition = TOOL_CONFIGS.find(t => t.key === vendor.key);
      if (!toolDefinition) return false;
      
      const requiredFields = toolDefinition.fields.map(f => f.key);
      return requiredFields.every(fieldKey => savedConfig[fieldKey] && String(savedConfig[fieldKey]).trim() !== '');
    });

  // Render the Client component with the dynamic list of interactive tools
  return <ChatClient configuredTools={configuredTools} />;
}
