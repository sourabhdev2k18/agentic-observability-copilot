import { createClient } from 'redis';
import { getVendorList } from '@/utils/envUtils';
import DashboardClient from './dashboard/DashboardClient';
import { TOOL_CONFIGS } from '@/constants/tools';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  
  const redis = createClient({ url: process.env.REDIS_URL });
  await redis.connect();
  const settingsString = await redis.get('app_tool_configurations');
  await redis.disconnect();

  const settings: any = settingsString ? JSON.parse(settingsString as string) : { configs: {} };
  const savedConfigs = settings.configs || {};

  const allPossibleVendors = getVendorList();

  const vendorsToDisplay = allPossibleVendors
    .map((vendor) => {
      const savedConfig = savedConfigs[vendor.key];
      let isConfigured = false;

      if (savedConfig) {
        const toolDefinition = TOOL_CONFIGS.find(t => t.key === vendor.key);
        if (toolDefinition) {
          if (vendor.key === 'gcp') {
            isConfigured = Array.isArray(savedConfig.GCP_PROJECT_KEYS_JSON) && savedConfig.GCP_PROJECT_KEYS_JSON.length > 0;
          } else {
            const requiredFields = toolDefinition.fields.map(f => f.key);
            isConfigured = requiredFields.every(fieldKey => 
              savedConfig[fieldKey] && String(savedConfig[fieldKey]).trim() !== ''
            );
          }
        }
      }
      
      return { ...vendor, isConfigured };
    })
    .filter(vendor => vendor.isConfigured);

  return <DashboardClient vendors={vendorsToDisplay} />;
}
