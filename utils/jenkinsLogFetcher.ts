// file: utils/jenkinsLogFetcher.ts
import { getRedisClient } from '@/utils/redisClient';
import logger from '@/utils/logger';

const SETTINGS_KEY = 'app_tool_configurations';

export interface JenkinsBuildLog {
  build: number;
  log: string;
  jobName: string;
}

export async function fetchJenkinsLogs(): Promise<JenkinsBuildLog[]> {
    const redis = await getRedisClient();
    const settingsString = await redis.get(SETTINGS_KEY);
    if (!settingsString) {
      throw new Error('Tool settings not found in the database.');
    }
    
    const settings: any = JSON.parse(settingsString);
    const jenkinsConfig = settings.configs?.jenkins;
    const jobNamesStr = jenkinsConfig?.JENKINS_JOB_NAMES || jenkinsConfig?.JENKINS_JOB_NAME;

    if (!jenkinsConfig?.JENKINS_BASE_URL || !jobNamesStr) {
        throw new Error('Jenkins URL or Job Names are not configured in settings.');
    }

    const jobNames = jobNamesStr.split(',').map((name: string) => name.trim()).filter(Boolean);
    const authHeader = `Basic ${btoa(`${jenkinsConfig.JENKINS_USER}:${jenkinsConfig.JENKINS_API_TOKEN}`)}`;

    const allLogPromises = jobNames.map(async (jobName: string) => {
      try {
        const encodedJobName = encodeURIComponent(jobName);
        const jenkinsUrl = `${jenkinsConfig.JENKINS_BASE_URL}/job/${encodedJobName}/api/json?tree=builds[number,url]`;
        
        const res = await fetch(jenkinsUrl, { headers: { 'Authorization': authHeader } });
        if (!res.ok) {
          throw new Error(`Failed to fetch builds for job: ${jobName} (Status: ${res.status})`);
        }
        const data = await res.json();
        const recentBuilds = (data.builds || []).slice(0, 10); // Get the 10 most recent builds

        const logPromisesForJob = recentBuilds.map(async (build: any) => {
            const logRes = await fetch(`${build.url}consoleText`, { headers: { 'Authorization': authHeader } });
            const logText = await logRes.text();
            return { build: build.number, log: logText, jobName: jobName };
        });

        return Promise.all(logPromisesForJob);
      } catch (error) {
        logger.warn({ err: error, jobName }, `Could not fetch logs for Jenkins job.`);
        return []; // Return an empty array on failure for this specific job
      }
    });

    const logsFromAllJobsNested = await Promise.all(allLogPromises);
    const logs = logsFromAllJobsNested.flat();
    return logs;
}
