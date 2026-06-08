import { readFileSync } from "node:fs";

import { findEntry } from "./catalog.js";
import { stripFrontmatter } from "./sections.js";
import type { CatalogId, DesignCatalogIndex, SearchResult } from "./types.js";

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,./]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
}

function makeSnippet(text: string, index: number, radius = 80): string {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + radius);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return `${prefix}${text.slice(start, end).replace(/\s+/g, " ").trim()}${suffix}`;
}

export function listDesignSystems(
  index: DesignCatalogIndex,
  options: {
    catalog?: CatalogId;
    query?: string;
    language?: "en" | "ja";
    limit?: number;
    offset?: number;
  },
): {
  total: number;
  items: Array<{
    id: string;
    catalog: CatalogId;
    title: string;
    description: string;
    language: "en" | "ja";
    sectionCount: number;
    hasPreview: boolean;
    resourceUri: string;
  }>;
} {
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  const tokens = options.query ? tokenize(options.query) : [];

  let filtered = index.entries;

  if (options.catalog) {
    filtered = filtered.filter((entry) => entry.catalog === options.catalog);
  }

  if (options.language) {
    filtered = filtered.filter((entry) => entry.language === options.language);
  }

  if (tokens.length > 0) {
    filtered = filtered.filter((entry) => {
      const haystack = `${entry.id} ${entry.title} ${entry.description}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }

  const total = filtered.length;
  const page = filtered.slice(offset, offset + limit);

  return {
    total,
    items: page.map((entry) => ({
      id: entry.id,
      catalog: entry.catalog,
      title: entry.title,
      description: entry.description,
      language: entry.language,
      sectionCount: entry.sections.length,
      hasPreview: entry.hasPreview,
      resourceUri: `design-md://${entry.catalog}/${entry.id}`,
    })),
  };
}

export function searchDesignContent(
  index: DesignCatalogIndex,
  query: string,
  options: {
    catalog?: CatalogId;
    limit?: number;
  } = {},
): SearchResult[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) {
    return [];
  }

  const limit = options.limit ?? 20;
  const results: SearchResult[] = [];

  for (const entry of index.entries) {
    if (options.catalog && entry.catalog !== options.catalog) {
      continue;
    }

    const content = stripFrontmatter(readFileSync(entry.path, "utf8")).toLowerCase();
    const titleHaystack = `${entry.id} ${entry.title}`.toLowerCase();
    let score = 0;
    const matches: SearchResult["matches"] = [];

    for (const token of tokens) {
      if (titleHaystack.includes(token)) {
        score += 5;
        matches.push({
          field: "title",
          snippet: entry.title,
        });
      }

      if (entry.id.toLowerCase().includes(token)) {
        score += 4;
        matches.push({
          field: "id",
          snippet: entry.id,
        });
      }

      const contentIndex = content.indexOf(token);
      if (contentIndex !== -1) {
        score += 2;
        matches.push({
          field: "content",
          snippet: makeSnippet(content, contentIndex),
        });
      }
    }

    if (score > 0) {
      results.push({
        id: entry.id,
        catalog: entry.catalog,
        title: entry.title,
        score,
        matches: dedupeMatches(matches).slice(0, 3),
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

function dedupeMatches(
  matches: SearchResult["matches"],
): SearchResult["matches"] {
  const seen = new Set<string>();
  const unique: SearchResult["matches"] = [];

  for (const match of matches) {
    const key = `${match.field}:${match.snippet}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(match);
  }

  return unique;
}

export function getComparableEntry(
  index: DesignCatalogIndex,
  catalog: CatalogId,
  id: string,
) {
  const entry = findEntry(index, catalog, id);
  if (!entry) {
    return null;
  }

  return {
    entry,
    content: readFileSync(entry.path, "utf8"),
  };
}
