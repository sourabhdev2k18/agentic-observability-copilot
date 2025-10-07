import { NextResponse } from 'next/server';
import { fetchCloudwatchLogs } from '@/utils/cloudwatchLogFetcher';
import logger from '@/utils/logger';

export async function GET() {
  try {
    // The route is now much simpler and uses the robust, reusable function.
    const results = await fetchCloudwatchLogs();
    return NextResponse.json({ logGroups: results });
  } catch (error: any) {
    logger.error({ err: error }, 'Error in CloudWatch log route.');
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

