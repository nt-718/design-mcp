import {
  McpServer,
  ResourceTemplate,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import {
  buildCatalogIndex,
  findEntry,
  parseResourceUri,
  readDesignContent,
  resourceUri,
} from "./catalog.js";
import { extractSection } from "./sections.js";
import { listDesignSystems, searchDesignContent } from "./search.js";
import type { CatalogId } from "./types.js";

const SERVER_NAME = "design-md-mcp";
const SERVER_VERSION = "0.1.0";

const catalogSchema = z.enum(["global", "jp"]);

function textResult(text: string, isError = false) {
  return {
    content: [{ type: "text" as const, text }],
    ...(isError ? { isError: true } : {}),
  };
}

function jsonResult(value: unknown) {
  return textResult(JSON.stringify(value, null, 2));
}

function formatStartupError(root: string, cause?: string): string {
  const lines = [
    `[${SERVER_NAME}] Failed to load design system data from: ${root}`,
  ];

  if (cause) {
    lines.push(`[${SERVER_NAME}] Cause: ${cause}`);
  }

  lines.push(
    `[${SERVER_NAME}] If you use this server from another repository, Cursor's MCP sandbox may block reads outside the workspace.`,
    `[${SERVER_NAME}] Fix: set "sandboxEnabled": false in ~/.cursor/mcp.json, or allow read access to DESIGN_MD_ROOT.`,
    `[${SERVER_NAME}] Also verify DESIGN_MD_ROOT points to the directory containing awesome-design-md-main/ and awesome-design-md-jp-main/.`,
  );

  return lines.join("\n");
}

async function main(): Promise<void> {
  let index;
  try {
    index = buildCatalogIndex();
  } catch (error) {
    const root = process.env.DESIGN_MD_ROOT ?? "(auto-detect failed)";
    const cause = error instanceof Error ? error.message : String(error);
    console.error(formatStartupError(root, cause));
    process.exit(1);
  }

  if (index.entries.length === 0) {
    console.error(formatStartupError(index.root));
    process.exit(1);
  }

  console.error(
    `[${SERVER_NAME}] Indexed ${index.entries.length} design systems from ${index.root}`,
  );

  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      instructions: [
        "This server provides DESIGN.md design system specifications from awesome-design-md collections.",
        "Use list_design_systems to discover available brands, then get_design_system or get_design_section for details.",
        "Catalogs: global (English, developer-focused sites) and jp (Japanese sites with JP typography rules).",
        "Prefer get_design_section when you only need colors, typography, or components to save context.",
        "Resource URIs follow design-md://{catalog}/{id} (e.g. design-md://global/vercel).",
      ].join(" "),
    },
  );

  server.registerTool(
    "list_design_systems",
    {
      title: "List design systems",
      description:
        "List available DESIGN.md entries. Filter by catalog (global/jp), language, or keyword query.",
      inputSchema: {
        catalog: catalogSchema
          .optional()
          .describe("Filter by catalog: global or jp"),
        query: z
          .string()
          .optional()
          .describe("Keyword search against id, title, and description"),
        language: z
          .enum(["en", "ja"])
          .optional()
          .describe("Filter by document language"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe("Max results (default 50)"),
        offset: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Pagination offset (default 0)"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (args) => {
      const result = listDesignSystems(index, args);
      return jsonResult(result);
    },
  );

  server.registerTool(
    "get_design_system",
    {
      title: "Get design system",
      description:
        "Retrieve a full DESIGN.md document or metadata for a specific site.",
      inputSchema: {
        catalog: catalogSchema.describe("Catalog: global or jp"),
        id: z
          .string()
          .describe("Site id (directory name), e.g. vercel, smarthr, stripe"),
        includeContent: z
          .boolean()
          .optional()
          .describe("Include full DESIGN.md content (default true)"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ catalog, id, includeContent = true }) => {
      const entry = findEntry(index, catalog as CatalogId, id);
      if (!entry) {
        return textResult(
          `Design system not found: ${catalog}/${id}. Use list_design_systems to browse available entries.`,
          true,
        );
      }

      const payload: Record<string, unknown> = {
        id: entry.id,
        catalog: entry.catalog,
        title: entry.title,
        description: entry.description,
        language: entry.language,
        resourceUri: resourceUri(entry.catalog, entry.id),
        sectionCount: entry.sections.length,
        sections: entry.sections.map((section) => ({
          heading: section.heading,
          normalizedName: section.normalizedName,
        })),
        hasPreview: entry.hasPreview,
        sizeBytes: entry.sizeBytes,
      };

      if (includeContent) {
        payload.content = readDesignContent(entry);
      }

      return jsonResult(payload);
    },
  );

  server.registerTool(
    "get_design_section",
    {
      title: "Get design section",
      description:
        "Retrieve a specific section from a DESIGN.md (e.g. Colors, Typography, Component Stylings).",
      inputSchema: {
        catalog: catalogSchema.describe("Catalog: global or jp"),
        id: z.string().describe("Site id"),
        section: z
          .string()
          .describe(
            "Section name or keyword, e.g. color, typography, layout, responsive",
          ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ catalog, id, section }) => {
      const entry = findEntry(index, catalog as CatalogId, id);
      if (!entry) {
        return textResult(
          `Design system not found: ${catalog}/${id}`,
          true,
        );
      }

      const content = readDesignContent(entry);
      const extracted = extractSection(content, entry.sections, section);

      if (!extracted) {
        const available = entry.sections.map((s) => s.heading).join(", ");
        return textResult(
          `Section "${section}" not found in ${catalog}/${id}. Available sections: ${available}`,
          true,
        );
      }

      return textResult(extracted);
    },
  );

  server.registerTool(
    "search_design_content",
    {
      title: "Search design content",
      description:
        "Full-text search across DESIGN.md files. Useful for finding color tokens, font names, or patterns.",
      inputSchema: {
        query: z.string().min(2).describe("Search query"),
        catalog: catalogSchema
          .optional()
          .describe("Optional catalog filter"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Max results (default 20)"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ query, catalog, limit }) => {
      const results = searchDesignContent(index, query, { catalog, limit });
      return jsonResult({ query, total: results.length, results });
    },
  );

  const designResourceTemplate = new ResourceTemplate(
    "design-md://{catalog}/{id}",
    {
      list: async () => ({
        resources: index.entries.map((entry) => ({
          uri: resourceUri(entry.catalog, entry.id),
          name: `${entry.catalog}/${entry.id}`,
          title: entry.title,
          description: entry.description,
          mimeType: "text/markdown",
        })),
      }),
      complete: {
        catalog: async () => ["global", "jp"],
        id: async (value, context) => {
          const catalog = context?.arguments?.catalog as CatalogId | undefined;
          const entries = catalog
            ? index.entries.filter((entry) => entry.catalog === catalog)
            : index.entries;
          const needle = value.toLowerCase();
          return entries
            .map((entry) => entry.id)
            .filter((id) => id.toLowerCase().includes(needle))
            .slice(0, 30);
        },
      },
    },
  );

  server.registerResource(
    "design-system",
    designResourceTemplate,
    {
      title: "DESIGN.md",
      description: "Design system specification documents",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const parsed = parseResourceUri(uri.href);
      if (!parsed) {
        throw new Error(`Invalid resource URI: ${uri.href}`);
      }

      const entry = findEntry(index, parsed.catalog, parsed.id);
      if (!entry) {
        throw new Error(`Resource not found: ${uri.href}`);
      }

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: readDesignContent(entry),
          },
        ],
      };
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`[${SERVER_NAME}] Running on stdio`);
}

main().catch((error) => {
  console.error(`[${SERVER_NAME}] Fatal error:`, error);
  process.exit(1);
});
