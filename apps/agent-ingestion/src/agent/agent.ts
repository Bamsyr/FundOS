import { createTool } from '@fundos/ai';
import { createEssentialAgent } from '@fundos/mcp';
import { z } from 'zod';

const parseCsvTool = createTool({
  name: 'parseCsv',
  description: 'Parses and cleans CSV data from a URL',
  schema: z.object({ fileUrl: z.string() }),
  handler: async ({ fileUrl }) => {
    // TODO: implement papaparse logic
    return { rows: [], errors: [] };
  },
});

const storeRawTool = createTool({
  name: 'storeRaw',
  description: 'Writes data to BigQuery raw layer',
  schema: z.object({ table: z.string(), rows: z.array(z.any()) }),
  handler: async ({ table, rows }) => {
    // TODO: implement BigQuery insert
    return { inserted: rows.length, jobId: 'bq-job-123' };
  },
});

// Domain tools (parse/store) plus the shared MCP essential tools.
export const ingestionAgent = createEssentialAgent({
  name: 'agent-ingestion',
  system: 'You are the Ingestion Agent. Normalize and validate incoming data.',
  extraTools: [parseCsvTool, storeRawTool],
});
