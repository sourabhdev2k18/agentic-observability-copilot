import { getRedisClient } from "@/utils/redisClient";
import { NextRequest, NextResponse } from "next/server";
import { getVendorList } from "@/utils/envUtils";
import { fetchGcpLogs } from "@/utils/gcpLogFetcher";
import { fetchCloudwatchLogs } from "@/utils/cloudwatchLogFetcher";
import { fetchJenkinsLogs } from "@/utils/jenkinsLogFetcher";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { PromptTemplate } from "@langchain/core/prompts";
import { JsonOutputParser } from "@langchain/core/output_parsers";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import logger from "@/utils/logger";
import path from "path";

const MODEL = process.env.GEMINI_LLM_MODEL || 'gemini-2.5-flash';

// --- Interfaces for Structured Output ---
interface Vulnerability {
  title: string;
  description: string;
  riskLevel: "Critical" | "High" | "Medium" | "Low";
  recommendation: string;
  affectedPods?: string[];
}
interface K8sNamespaceReport {
  namespaceName: string;
  vulnerabilities: Vulnerability[];
}
interface K8sClusterReport {
  clusterName: string;
  namespaces: K8sNamespaceReport[];
}
interface ScanReport {
  title: string;
  summary: string;
  vulnerabilities?: Vulnerability[];
  clusters?: K8sClusterReport[];
}

// --- Gemini Model and JSON Parser ---
const model = new ChatGoogleGenerativeAI({
  model: MODEL,
  apiKey: process.env.GEMINI_API_KEY,
});
const jsonParser = new JsonOutputParser<ScanReport>();

// Prompt for GCP
const gcpPrompt = PromptTemplate.fromTemplate(
  `You are a senior security analyst specializing in Google Cloud Platform. Analyze the provided GCP logs to identify potential security vulnerabilities, misconfigurations, or suspicious activities. Based on your analysis, generate a vulnerability report. **You must respond with only a valid JSON object** that conforms to the following structure:
\`\`\`json
{{
  "title": "GCP Log Vulnerability Scan Report",
  "summary": "A brief summary of your overall findings.",
  "vulnerabilities": [
    {{
      "title": "A short, descriptive title for the vulnerability.",
      "description": "A detailed explanation of the vulnerability and why it is a risk, based on the logs.",
      "riskLevel": "Critical | High | Medium | Low",
      "recommendation": "A concrete, actionable step to fix the issue."
    }}
  ]
}}
\`\`\`
If no vulnerabilities are found, the "vulnerabilities" array should be empty.
Here are the logs to analyze:
--- LOGS START ---
{log_context}
--- LOGS END ---`,
);
const gcpScanChain = gcpPrompt.pipe(model).pipe(jsonParser);

// Prompt for AWS CloudWatch
const awsPrompt = PromptTemplate.fromTemplate(
  `You are a senior security analyst specializing in AWS. Your task is to analyze the provided AWS CloudWatch logs to identify potential security vulnerabilities, misconfigurations, or suspicious activities. Based on your analysis, generate a vulnerability report. **You must respond with only a valid JSON object** that conforms to the following structure:
\`\`\`json
{{
  "title": "AWS CloudWatch Log Vulnerability Scan Report",
  "summary": "A brief summary of your overall findings.",
  "vulnerabilities": [
    {{
      "title": "A short, descriptive title for the vulnerability.",
      "description": "A detailed explanation of the vulnerability and why it is a risk, based on the logs.",
      "riskLevel": "Critical | High | Medium | Low",
      "recommendation": "A concrete, actionable step to fix the issue."
    }}
  ]
}}
\`\`\`
If no vulnerabilities are found, the "vulnerabilities" array should be empty.
Here are the logs to analyze:
--- LOGS START ---
{log_context}
--- LOGS END ---`,
);
const awsScanChain = awsPrompt.pipe(model).pipe(jsonParser);

// Prompt for JENKINS Builds
const jenkinsPrompt = PromptTemplate.fromTemplate(
  `You are a senior DevSecOps engineer. Your task is to analyze the provided Jenkins build logs for security vulnerabilities and misconfigurations.

Review the build logs carefully. Look for common CI/CD security issues like:
- **Leaked Secrets:** Plaintext passwords, API keys, tokens (e.g., "sk_live_", "xoxp-"), or private keys ("BEGIN RSA PRIVATE KEY").
- **Insecure Dependencies:** Mentions of vulnerable libraries being downloaded or used (e.g., log4j, outdated openssl).
- **Failed Security Tests:** Any failed build steps related to security scanning tools like Snyk, Trivy, SonarQube, or other SAST/DAST tools.
- **Insecure Scripting:** Use of commands that disable security checks (e.g., 'curl -k', 'git --no-verify'), or hardcoded credentials in shell commands.
- **Exposed Build Artifacts:** Logs indicating that sensitive build artifacts are being published to public or insecure locations.

Based on your analysis, generate a vulnerability report. **You must respond with only a valid JSON object** that conforms to the following structure:
\`\`\`json
{{
  "title": "Jenkins Build Log Vulnerability Scan Report",
  "summary": "A brief summary of your overall findings across all jobs and builds.",
  "vulnerabilities": [
    {{
      "title": "A short, descriptive title for the vulnerability.",
      "description": "A detailed explanation of the vulnerability, including which job and build number it was found in.",
      "riskLevel": "Critical | High | Medium | Low",
      "recommendation": "A concrete, actionable step to fix the issue."
    }}
  ]
}}
\`\`\`
If no vulnerabilities are found, the "vulnerabilities" array should be empty.

Here are the logs to analyze:
--- LOGS START ---
{log_context}
--- LOGS END ---`,
);
const jenkinsScanChain = jenkinsPrompt.pipe(model).pipe(jsonParser);

// AWS Agent 1: The Investigator. Its only job is to use tools and produce a text summary.
const investigationPrompt = (region: string) =>
  `You are a DevSecOps agent investigating the **${region}** AWS region.
Your mission is to find security vulnerabilities by using the tools you have.
Your tools are: \`listLogGroups\` and \`getLogEvents\`.

Your process:
1. First, call \`listLogGroups\` to see all log groups.
2. Analyze the names of the log groups. Decide which ones are most important for security (e.g., cloudtrail, access logs, sensitive application logs).
3. For each important log group, call \`getLogEvents\` to inspect its logs.
4. After you have gathered all necessary information, write a detailed, plain-text summary of your findings. Describe any potential vulnerabilities you discovered. If you found nothing, state that clearly. This is your only final output.`;

// AWS Agent 2: The Reporter. Its only job is to format the Investigator's text into JSON.
const reportingPrompt = PromptTemplate.fromTemplate(
  `You are a report-formatting assistant. Your task is to convert the following raw text analysis of AWS logs into a structured JSON vulnerability report.

**Rules:**
- You must create a "summary" of the findings.
- You must identify each vulnerability found in the text.
- If the text mentions no vulnerabilities, the "vulnerabilities" array must be empty.

**JSON Structure:**
\`\`\`json
{{
  "title": "AWS MCP Agent Vulnerability Scan Report",
  "summary": "A brief summary of the findings from the raw text.",
  "vulnerabilities": [
    {{
      "title": "Vulnerability title.",
      "description": "Vulnerability description.",
      "riskLevel": "Critical | High | Medium | Low",
      "recommendation": "Actionable recommendation."
    }}
  ]
}}
\`\`\`

**Raw text to analyze:**
--- RAW TEXT START ---
{raw_findings}
--- RAW TEXT END ---`,
);
const reportingChain = reportingPrompt.pipe(model).pipe(jsonParser);

// KUBERNETS AGENT
const k8sSingleAgentPrompt = (clusters: string[], appNamespaces: string[]) =>
  `You are an autonomous Kubernetes security expert agent.
Your mission is to find and report on security misconfigurations across all available clusters.

Only investigate these application namespaces: ${appNamespaces.length ? appNamespaces.join(", ") : "none"}.

**Tools Description:**
- \`getContexts()\`: Returns a list of all available Kubernetes cluster contexts.
- \`setContext(name: string)\`: Sets the active cluster context.
- \`listNamespaces()\`: Returns a list of namespaces in the current context.
- \`listPods(namespace: string)\`: Returns a list of pods in a given namespace.
- \`getPod(namespace: string, name: string)\`: Returns the full YAML manifest for a specific pod.

**Your Investigation Process:**
1. First, call \`getContexts()\` to discover all clusters.
2. For each context, call \`setContext(name)\` to make it active.
3. Once a context is active, call \`listNamespaces\`. You **must skip** analysis of system namespaces like 'kube-system', 'kube-public', and 'kube-node-lease'.
4. For each non-system namespace, call \`listPods\`.
5. For each pod, call \`getPod\` to inspect its YAML manifest for security issues (e.g., running as root, privileged, missing limits, host network).
6. After inspecting all pods in all non-system namespaces across all contexts, you must compile your findings into the final JSON report.

**Output Rules:**
- To use a tool, respond with ONLY a JSON object like this: \`{"tool_call": {"name": "setContext", "args": {"name": "prod-cluster"}}}\`
- When your investigation is complete, your **final response must only be the report JSON object**, conforming to this structure:
\`\`\`json
{
  "title": "Kubernetes MCP Agent Vulnerability Scan Report",
  "summary": "A brief summary of your overall findings across all clusters.",
  "clusters": [
    {
      "clusterName": "The name of the cluster.",
      "namespaces": [
        {
          "namespaceName": "The name of the namespace.",
          "vulnerabilities": [
            {
              "title": "Vulnerability title.",
              "description": "Vulnerability description.",
              "riskLevel": "Critical | High | Medium | Low",
              "recommendation": "Actionable recommendation.",
              "affectedPods": ["pod-name-1", "pod-name-2"]
            }
          ]
        }
      ]
    }
  ]
}
\`\`\`

Begin your investigation now.`;

// --- Main API Handler ---
export async function POST(request: NextRequest) {
  try {
    const { tool } = await request.json();
    if (!tool) {
      return NextResponse.json(
        { error: "Tool selection is required." },
        { status: 400 },
      );
    }

    let scanResult: ScanReport;

    if (tool === "gcp") {
      const projectLogs = await fetchGcpLogs();
      const logContext = projectLogs
        .map((p) => `--- Logs for GCP Project: ${p.projectId} ---\n${p.logs}`)
        .join("\n\n");
      if (!logContext.trim())
        return NextResponse.json({
          result: {
            title: "Scan Not Performed",
            summary: "No GCP logs were found to scan.",
            vulnerabilities: [],
          },
        });
      scanResult = await gcpScanChain.invoke({ log_context: logContext });
    } else if (tool === "cloudwatch") {
      const logGroups = await fetchCloudwatchLogs();
      const logContext = logGroups
        .map(
          (lg) =>
            `--- Logs for ${lg.logGroupName} (Region: ${lg.region}) ---\n${lg.logs}`,
        )
        .join("\n\n");
      if (!logContext.trim())
        return NextResponse.json({
          result: {
            title: "Scan Not Performed",
            summary: "No CloudWatch logs were found to scan.",
            vulnerabilities: [],
          },
        });
      scanResult = await awsScanChain.invoke({ log_context: logContext });
    } else if (tool === "jenkins") {
      const buildLogs = await fetchJenkinsLogs();
      const logContext = buildLogs
        .map((b) => `--- Job: ${b.jobName}, Build: #${b.build} ---\n${b.log}`)
        .join("\n\n");
      if (!logContext.trim())
        return NextResponse.json({
          result: {
            title: "Scan Not Performed",
            summary: "No Jenkins build logs were found to scan.",
            vulnerabilities: [],
          },
        });
      scanResult = await jenkinsScanChain.invoke({ log_context: logContext });
    } else if (tool === "mcp-cloudwatch") {
      const redis = await getRedisClient();
      const settingsString = await redis.get("app_tool_configurations");
      if (!settingsString)
        throw new Error("MCP CloudWatch settings not found.");

      const settings = JSON.parse(settingsString);
      const awsConfig = settings.configs?.["mcp-cloudwatch"];

      let regionsToScan: string[] = [];
      if (awsConfig.AWS_REGIONS && awsConfig.AWS_REGIONS.trim() !== "") {
        regionsToScan = awsConfig.AWS_REGIONS.split(",")
          .map((r: string) => r.trim())
          .filter(Boolean);
      } else if (awsConfig.AWS_REGION && awsConfig.AWS_REGION.trim() !== "") {
        regionsToScan = [awsConfig.AWS_REGION.trim()];
      }

      if (regionsToScan.length === 0) {
        throw new Error(
          "No AWS Regions for MCP are configured for scanning. Please check your settings.",
        );
      }

      const allVulnerabilities: Vulnerability[] = [];
      const allSummaries: string[] = [];

      for (const region of regionsToScan) {
        try {
          const serverParams = new StdioClientTransport({
            command: "amazon-cloudwatch-logs-mcp-server",
            env: {
              ...process.env,
              AWS_ACCESS_KEY_ID: awsConfig.AWS_ACCESS_KEY_ID,
              AWS_SECRET_ACCESS_KEY: awsConfig.AWS_SECRET_ACCESS_KEY,
              AWS_REGION: region,
            },
          });

          const client = new Client({
            name: `scanner-mcp-client-${region}`,
            version: "1.0.0",
          });
          await client.connect(serverParams);

          const ai = new GoogleGenerativeAI(
            process.env.GEMINI_API_KEY as string,
          );
          // Initialize the model WITHOUT any tools
          const generativeModel = ai.getGenerativeModel({
            model: MODEL,
          });

          const conversationHistory = [
            { role: "user", parts: [{ text: investigationPrompt(region) }] },
          ];
          let rawFindings = "";
          const MAX_TURNS = 10;

          for (let i = 0; i < MAX_TURNS; i++) {
            const result = await generativeModel.generateContent({
              contents: conversationHistory,
            });
            const responseText = result.response.text();

            try {
              const responseJson = JSON.parse(responseText);

              if (responseJson.tool_call) {
                const call = responseJson.tool_call;
                const toolResult = await client.request(
                  { method: call.name, params: call.args as any },
                  z.any(),
                );
                // Update history with the AI's request and the tool's output
                conversationHistory.push({
                  role: "model",
                  parts: [{ text: responseText }],
                });
                conversationHistory.push({
                  role: "user",
                  parts: [
                    { text: `TOOL_OUTPUT: ${JSON.stringify(toolResult)}` },
                  ],
                });
              } else {
                // If it's valid JSON but not a tool call, assume it's the final report.
                rawFindings = responseText;
                break;
              }
            } catch (e) {
              // If JSON parsing fails, assume it's the final plain-text summary
              rawFindings = responseText;
              break;
            }
          }
          await client.close();

          if (!rawFindings) {
            throw new Error("Agent failed to produce a final summary.");
          }

          // --- Stage 2: Reporting ---
          const finalReport = await reportingChain.invoke({
            raw_findings: rawFindings,
          });

          if (
            finalReport.vulnerabilities &&
            finalReport.vulnerabilities.length > 0
          ) {
            const vulnerabilitiesWithRegion = finalReport.vulnerabilities.map(
              (vuln) => ({
                ...vuln,
                description: `(Region: ${region}) ${vuln.description}`,
              }),
            );
            allVulnerabilities.push(...vulnerabilitiesWithRegion);
          }
          allSummaries.push(
            `**Summary for ${region}:**\n${finalReport.summary}`,
          );
        } catch (error: any) {
          logger.error(
            { err: error, region },
            `Scan failed for region ${region}.`,
          );
          allSummaries.push(
            `**Summary for ${region}:**\nScan failed with error: ${error.message}`,
          );
        }
      }

      scanResult = {
        title: "AWS MCP Agent Multi-Region Vulnerability Scan Report",
        summary: allSummaries.join("\n\n---\n"),
        vulnerabilities: allVulnerabilities,
      };
    } else if (tool === "mcp-kubernetes") {
      const kubeConfigPath = path.join(process.cwd(), ".kube", "config");
      const serverParams = new StdioClientTransport({
        command: "npx",
        args: ["-y", "mcp-server-kubernetes"],
        env: { ...process.env, KUBECONFIG: kubeConfigPath },
      });

      const client = new Client({
        name: "scanner-mcp-k8s-client",
        version: "1.0.0",
      });
      await client.connect(serverParams);

      // --- filter system namespaces ---
      const systemNamespaces = [
        "kube-system",
        "kube-public",
        "kube-node-lease",
        "kube-monitoring",
        "default",
      ];

      // ✅ Added multiple clusters support
      const targetClusters = ["gke_idp-devops_us-central1-a_first-cluster"];

      let appNamespaces: string[] = ["deployapp"];
      logger.info("Using static clusters: " + targetClusters.join(", "));
      logger.info("Using static namespaces: " + appNamespaces.join(", "));

      if (!appNamespaces.length) {
        await client.close();
        return NextResponse.json({
          result: {
            title: "Kubernetes Scan Not Performed",
            summary:
              "Only system namespaces were found, so no application workloads were scanned.",
            clusters: [],
          },
        });
      }

      const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY as string);
      const generativeModel = ai.getGenerativeModel({
        model: MODEL,
      });

      const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));

      let finalReport: ScanReport | null = null;
      const MAX_TURNS = 20;

      // ✅ Loop through each cluster
      for (const cluster of targetClusters) {
        const conversationHistory = [
          {
            role: "user",
            parts: [
              {
                // ✅ Include cluster and namespaces info in the prompt
                text:
                  k8sSingleAgentPrompt([cluster], appNamespaces) +
                  `\nOnly investigate these application namespaces: ${appNamespaces.length ? appNamespaces.join(", ") : "none"}.`,
              },
            ],
          },
        ];

        for (let i = 0; i < MAX_TURNS; i++) {
          const maxRetries = 3;
          let result;
          for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
              result = await generativeModel.generateContent({
                contents: conversationHistory,
              });
              break;
            } catch (error: any) {
              if (
                error.message &&
                (error.message.includes("503") || error.message.includes("429"))
              ) {
                const retryAfter = error.retryDelay
                  ? parseInt(error.retryDelay) * 1000
                  : Math.pow(2, attempt) * 1000;

                console.warn(
                  `Rate limited. Retrying in ${Math.round(retryAfter / 1000)}s... (Attempt ${attempt + 1}/${maxRetries})`,
                );
                await wait(retryAfter);
              } else {
                throw error;
              }
            }
          }

          if (!result) {
            throw new Error(
              "Failed to get a response from the model after multiple retries.",
            );
          }

          const responseText = result.response.text();

          try {
              // Strip markdown code blocks if present
              let cleanedText = responseText.replace(/^```json\s*|```$/g, '').trim();

              // First parse attempt
              let parsed = JSON.parse(cleanedText);

              // If parsed is still a string (escaped JSON), parse again
              if (typeof parsed === "string") {
                  parsed = JSON.parse(parsed);
              }

              const responseJson = parsed;

              if (responseJson.tool_call) {
                  const call = responseJson.tool_call;
                  const toolResult = await client.request(
                      { method: call.name, params: call.args as any },
                      z.any()
                  );
                  conversationHistory.push({ role: "model", parts: [{ text: responseText }] });
                  conversationHistory.push({ role: "user", parts: [{ text: `TOOL_OUTPUT: ${JSON.stringify(toolResult)}` }] });
              } else {
                  finalReport = responseJson as ScanReport;
                  break;
              }
          } catch (e) {
              logger.warn(
                  { turn: i, responseText },
                  "K8s agent returned a non-JSON response. Treating as a conversational turn."
              );
              conversationHistory.push({ role: "model", parts: [{ text: responseText }] });
              conversationHistory.push({
                  role: "user",
                  parts: [
                      {
                          text: "Please continue your investigation. Remember to use your tools or provide the final JSON report.",
                      },
                  ],
              });
              if (i === MAX_TURNS - 1) {
                  throw new Error("K8s agent failed to produce a final report after multiple conversational turns.");
              }
          }
          await wait(1500);
        }
      }

      await client.close();

      if (!finalReport) {
        throw new Error(
          "K8s agent failed to produce a final report within the turn limit.",
        );
      }
      scanResult = finalReport;
    } else {
      const allTools = getVendorList();
      const selectedTool = allTools.find((t) => t.key === tool);
      scanResult = {
        title: `Scan for ${selectedTool?.name || tool}`,
        summary:
          "This is a placeholder response. The scanner for this tool is not yet implemented.",
        vulnerabilities: [],
      };
    }

    return NextResponse.json({ result: scanResult });
  } catch (error: any) {
    console.error("Scanner API Error:", error);
    return NextResponse.json(
      { error: "Failed to parse the AI's response or execute the MCP agent." },
      { status: 500 },
    );
  }
}
