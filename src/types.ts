export type CatalogId = "global" | "jp";

export interface SectionInfo {
  heading: string;
  normalizedName: string;
  startLine: number;
}

export interface DesignSystemEntry {
  id: string;
  catalog: CatalogId;
  title: string;
  description: string;
  path: string;
  sections: SectionInfo[];
  sizeBytes: number;
  hasPreview: boolean;
  language: "en" | "ja";
}

export interface DesignCatalogIndex {
  root: string;
  entries: DesignSystemEntry[];
  builtAt: string;
}

export interface SearchResult {
  id: string;
  catalog: CatalogId;
  title: string;
  score: number;
  matches: Array<{
    field: "title" | "id" | "content";
    snippet: string;
  }>;
}

export const CATALOG_DIRS: Record<
  CatalogId,
  { dirName: string; language: "en" | "ja"; label: string }
> = {
  global: {
    dirName: "awesome-design-md-main/design-md",
    language: "en",
    label: "Global (awesome-design-md)",
  },
  jp: {
    dirName: "awesome-design-md-jp-main/design-md",
    language: "ja",
    label: "Japanese (awesome-design-md-jp)",
  },
};
