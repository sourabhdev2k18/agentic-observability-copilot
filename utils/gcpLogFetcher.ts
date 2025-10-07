// file: utils/gcpLogFetcher.ts
import { Logging } from '@google-cloud/logging';
import { getRedisClient } from '@/utils/redisClient';
import logger from '@/utils/logger';

const SETTINGS_KEY = 'app_tool_configurations';

type GcpProjectLog = {
  projectId: string;
  logs: string;
};

export async function fetchGcpLogs(): Promise<GcpProjectLog[]> {
  const redis = await getRedisClient();
  const settingsString = await redis.get(SETTINGS_KEY);
  if (!settingsString) throw new Error('GCP settings not found in database.');

  const settings: any = JSON.parse(settingsString);
  const gcpKeys = settings.configs?.gcp?.GCP_PROJECT_KEYS_JSON;
  if (!gcpKeys || !Array.isArray(gcpKeys) || gcpKeys.length === 0) {
    throw new Error('GCP project keys are not configured in settings.');
  }

  const promises = gcpKeys.map(async (keyJson: string): Promise<GcpProjectLog> => {
    try {
      const credentials = JSON.parse(keyJson);
      const projectId = credentials.project_id;
      const logging = new Logging({ projectId, credentials });

      const filter = `timestamp>="${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}" AND logName !~ "cloudaudit.googleapis.com"`;
      
      const [entries] = await logging.getEntries({ filter, pageSize: 100, orderBy: 'timestamp desc' });
      
      logger.info({ project: projectId, count: entries.length }, "Fetched log entries for project.");

      const logs = entries.map(entry => {
        const metadata = entry.metadata;
        const timestamp = new Date(metadata.timestamp as any).toISOString();
        const severity = metadata.severity ?? 'DEFAULT';
        const message = typeof entry.data === 'object' ? JSON.stringify(entry.data, null, 2) : String(entry.data);
        return `${timestamp} | ${severity} | ${message.trim()}`;
      }).join('\n');

      return { projectId, logs: logs || 'No recent logs found.' };
    } catch (err: any) {
      logger.error({ err, partialKey: keyJson.slice(0, 50) }, `Failed to process a GCP key.`);
      return { projectId: `Error processing a key`, logs: err.message };
    }
  });

  return Promise.all(promises);
}
