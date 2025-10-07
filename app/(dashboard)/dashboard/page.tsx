// file: app/(dashboard)/dashboard/page.tsx
import { createClient } from 'redis';
import { getVendorList } from '@/utils/envUtils';
import DashboardClient from './DashboardClient';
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
    .filter(vendor => {
      const savedConfig = savedConfigs[vendor.key];
      if (!savedConfig) return false;

      const toolDefinition = TOOL_CONFIGS.find(t => t.key === vendor.key);
      if (!toolDefinition) return false;

 
      if (vendor.key === 'gcp') {
        return Array.isArray(savedConfig.GCP_PROJECT_KEYS_JSON) && savedConfig.GCP_PROJECT_KEYS_JSON.length > 0;
      } else {
  
        const requiredFields = toolDefinition.fields.map(f => f.key);
        return requiredFields.every(fieldKey => 
          savedConfig[fieldKey] && String(savedConfig[fieldKey]).trim() !== ''
        );
      }
    });

  return <DashboardClient vendors={vendorsToDisplay} />;
}
