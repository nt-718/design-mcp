import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { extractTitleAndDescription, parseSections } from "./sections.js";
import {
  CATALOG_DIRS,
  type CatalogId,
  type DesignCatalogIndex,
  type DesignSystemEntry,
} from "./types.js";

const moduleDir = dirname(fileURLToPath(import.meta.url));

export function getDefaultDesignMdRoot(): string {
  return resolve(moduleDir, "..", "..");
}

export function resolveDesignMdRoot(): string {
  if (process.env.DESIGN_MD_ROOT) {
    return resolve(process.env.DESIGN_MD_ROOT);
  }

  const candidates = [
    getDefaultDesignMdRoot(),
    resolve(process.cwd()),
    resolve(getDefaultDesignMdRoot(), ".."),
  ];

  for (const candidate of candidates) {
    if (hasCatalogData(candidate)) {
      return candidate;
    }
  }

  return getDefaultDesignMdRoot();
}

function hasCatalogData(root: string): boolean {
  return (Object.keys(CATALOG_DIRS) as CatalogId[]).some((catalog) =>
    existsSync(join(root, CATALOG_DIRS[catalog].dirName)),
  );
}

export function buildCatalogIndex(root = resolveDesignMdRoot()): DesignCatalogIndex {
  const entries: DesignSystemEntry[] = [];

  for (const catalog of Object.keys(CATALOG_DIRS) as CatalogId[]) {
    const catalogPath = join(root, CATALOG_DIRS[catalog].dirName);
    if (!existsSync(catalogPath)) {
      continue;
    }

    const siteDirs = readdirSync(catalogPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    for (const id of siteDirs) {
      const designPath = join(catalogPath, id, "DESIGN.md");
      if (!existsSync(designPath)) {
        continue;
      }

      const content = readFileSync(designPath, "utf8");
      const { title, description } = extractTitleAndDescription(content);
      const previewPath = join(catalogPath, id, "preview.html");

      entries.push({
        id,
        catalog,
        title,
        description,
        path: designPath,
        sections: parseSections(content),
        sizeBytes: statSync(designPath).size,
        hasPreview: existsSync(previewPath),
        language: CATALOG_DIRS[catalog].language,
      });
    }
  }

  return {
    root,
    entries,
    builtAt: new Date().toISOString(),
  };
}

export function findEntry(
  index: DesignCatalogIndex,
  catalog: CatalogId,
  id: string,
): DesignSystemEntry | undefined {
  const normalizedId = id.toLowerCase();
  return index.entries.find(
    (entry) =>
      entry.catalog === catalog &&
      (entry.id === id || entry.id.toLowerCase() === normalizedId),
  );
}

export function readDesignContent(entry: DesignSystemEntry): string {
  return readFileSync(entry.path, "utf8");
}

export function resourceUri(catalog: CatalogId, id: string): string {
  return `design-md://${catalog}/${id}`;
}

export function parseResourceUri(uri: string): { catalog: CatalogId; id: string } | null {
  const match = uri.match(/^design-md:\/\/(global|jp)\/([^/]+)$/);
  if (!match) {
    return null;
  }

  return {
    catalog: match[1] as CatalogId,
    id: decodeURIComponent(match[2]),
  };
}
