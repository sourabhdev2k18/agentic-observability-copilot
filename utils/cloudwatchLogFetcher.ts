// file: utils/cloudwatchLogFetcher.ts
import { CloudWatchLogsClient, FilterLogEventsCommand, type FilteredLogEvent, type FilterLogEventsCommandOutput } from '@aws-sdk/client-cloudwatch-logs';
import { getRedisClient } from '@/utils/redisClient';
import logger from '@/utils/logger';

const SETTINGS_KEY = 'app_tool_configurations';

export interface LogGroupData {
  region: string;
  logGroupName: string;
  logs: string;
}

export async function fetchCloudwatchLogs(): Promise<LogGroupData[]> {
    const redis = await getRedisClient();
    const settingsString = await redis.get(SETTINGS_KEY);
    if (!settingsString) throw new Error('CloudWatch settings not found in Redis.');

    const settings: any = JSON.parse(settingsString);
    const awsConfig = settings.configs?.cloudwatch;

    if (!awsConfig?.AWS_ACCESS_KEY_ID || !awsConfig?.AWS_SECRET_ACCESS_KEY || !awsConfig?.AWS_REGIONS_LOG_GROUPS) {
      throw new Error('AWS credentials or region/log group config is missing in settings.');
    }

    const regionConfigs = JSON.parse(awsConfig.AWS_REGIONS_LOG_GROUPS);
    const allLogPromises: Promise<LogGroupData>[] = [];

    for (const config of regionConfigs) {
      const { region, logGroups } = config;
      if (!region || !logGroups || !Array.isArray(logGroups) || logGroups.length === 0) continue;

      const client = new CloudWatchLogsClient({
        region: region,
        credentials: {
          accessKeyId: awsConfig.AWS_ACCESS_KEY_ID,
          secretAccessKey: awsConfig.AWS_SECRET_ACCESS_KEY,
        },
      });

      for (const logGroupName of logGroups) {
        const promise = (async (): Promise<LogGroupData> => {
          try {
            // ENHANCEMENT: Extend fetch duration to 7 days for a more comprehensive scan.
            const startTime = Date.now() - 7 * 24 * 60 * 60 * 1000;
            const allEvents: FilteredLogEvent[] = [];
            let nextToken: string | undefined = undefined;

            // ENHANCEMENT: Loop until all logs in the time window are fetched, removing the hard 1500 event limit.
            while (true) {
              const command = new FilterLogEventsCommand({
                logGroupName,
                startTime,
                interleaved: true,
                nextToken,
                limit: 1000, // Fetch in chunks of 1000
              });

              const response: FilterLogEventsCommandOutput = await client.send(command);
              if (response.events) {
                allEvents.push(...response.events);
              }
              
              if (response.nextToken) {
                nextToken = response.nextToken;
              } else {
                break; // No more pages, exit the loop
              }
            }
            
            const logs = allEvents.length > 0
              ? allEvents.map(event => event.message?.trim() || '').filter(Boolean).join('\n')
              : 'No recent logs found in the last 7 days.';
            
            logger.info({ region, logGroupName, count: allEvents.length }, `Fetched logs for CloudWatch group.`);
            return { region, logGroupName, logs };
          } catch (err: any) {
            logger.error({ err, region, logGroupName }, 'Failed to fetch logs for a specific CloudWatch group');
            return { region, logGroupName, logs: `Error fetching logs: ${err.message}` };
          }
        })();
        allLogPromises.push(promise);
      }
    }
    return Promise.all(allLogPromises);
}


// // file: utils/cloudwatchLogFetcher.ts
// import { CloudWatchLogsClient, FilterLogEventsCommand, type FilteredLogEvent } from '@aws-sdk/client-cloudwatch-logs';
// import { getRedisClient } from '@/utils/redisClient';
// import logger from '@/utils/logger';

// const SETTINGS_KEY = 'app_tool_configurations';

// export interface LogGroupData {
//   region: string;
//   logGroupName: string;
//   logs: string;
// }

// export async function fetchCloudwatchLogs(): Promise<LogGroupData[]> {
//     const redis = await getRedisClient();
//     const settingsString = await redis.get(SETTINGS_KEY);
//     if (!settingsString) throw new Error('CloudWatch settings not found in Redis.');

//     const settings: any = JSON.parse(settingsString);
//     const awsConfig = settings.configs?.cloudwatch;

//     if (!awsConfig?.AWS_ACCESS_KEY_ID || !awsConfig?.AWS_SECRET_ACCESS_KEY || !awsConfig?.AWS_REGIONS_LOG_GROUPS) {
//       throw new Error('AWS credentials or region/log group config is missing in settings.');
//     }

//     const regionConfigs = JSON.parse(awsConfig.AWS_REGIONS_LOG_GROUPS);
//     const allLogPromises: Promise<LogGroupData>[] = [];

//     for (const config of regionConfigs) {
//       const { region, logGroups } = config;
//       if (!region || !logGroups || !Array.isArray(logGroups) || logGroups.length === 0) continue;

//       const client = new CloudWatchLogsClient({
//         region: region,
//         credentials: {
//           accessKeyId: awsConfig.AWS_ACCESS_KEY_ID,
//           secretAccessKey: awsConfig.AWS_SECRET_ACCESS_KEY,
//         },
//       });

//       for (const logGroupName of logGroups) {
//         const promise = (async (): Promise<LogGroupData> => {
//           try {
//             // ENHANCEMENT: Extend fetch duration to 7 days for a more comprehensive scan.
//             const startTime = Date.now() - 7 * 24 * 60 * 60 * 1000;
//             const allEvents: FilteredLogEvent[] = [];
//             let nextToken: string | undefined = undefined;

//             // ENHANCEMENT: Loop until all logs in the time window are fetched, removing the hard 1500 event limit.
//             while (true) {
//               const command = new FilterLogEventsCommand({
//                 logGroupName,
//                 startTime,
//                 interleaved: true,
//                 nextToken,
//                 limit: 1000, // Fetch in chunks of 1000
//               });

//               const response = await client.send(command);
//               if (response.events) {
//                 allEvents.push(...response.events);
//               }
              
//               if (response.nextToken) {
//                 nextToken = response.nextToken;
//               } else {
//                 break; // No more pages, exit the loop
//               }
//             }
            
//             const logs = allEvents.length > 0
//               ? allEvents.map(event => event.message?.trim() || '').filter(Boolean).join('\n')
//               : 'No recent logs found in the last 7 days.';
            
//             logger.info({ region, logGroupName, count: allEvents.length }, `Fetched logs for CloudWatch group.`);
//             return { region, logGroupName, logs };
//           } catch (err: any) {
//             logger.error({ err, region, logGroupName }, 'Failed to fetch logs for a specific CloudWatch group');
//             return { region, logGroupName, logs: `Error fetching logs: ${err.message}` };
//           }
//         })();
//         allLogPromises.push(promise);
//       }
//     }
//     return Promise.all(allLogPromises);
// }
