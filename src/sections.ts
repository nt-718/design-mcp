import type { SectionInfo } from "./types.js";

export function normalizeSectionName(heading: string): string {
  return heading
    .replace(/^\d+\.\s*/, "")
    .replace(/\s*&\s*/g, " and ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function parseSections(content: string): SectionInfo[] {
  const lines = content.split("\n");
  const sections: SectionInfo[] = [];

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^##\s+(.+)$/);
    if (!match) {
      continue;
    }

    const heading = match[1].trim();
    sections.push({
      heading,
      normalizedName: normalizeSectionName(heading),
      startLine: i + 1,
    });
  }

  return sections;
}

export function extractSection(
  content: string,
  sections: SectionInfo[],
  query: string,
): string | null {
  const normalizedQuery = normalizeSectionName(query);

  const index = sections.findIndex((section) => {
    if (section.normalizedName === normalizedQuery) {
      return true;
    }
    if (section.heading.toLowerCase().includes(query.toLowerCase())) {
      return true;
    }
    return section.normalizedName.includes(normalizedQuery);
  });

  if (index === -1) {
    return null;
  }

  const startLine = sections[index].startLine - 1;
  const endLine =
    index + 1 < sections.length
      ? sections[index + 1].startLine - 1
      : linesLength(content);

  return content.split("\n").slice(startLine, endLine).join("\n").trim();
}

function linesLength(content: string): number {
  return content.split("\n").length;
}

function parseSimpleFrontmatter(content: string): {
  name?: string;
  description?: string;
} {
  if (!content.startsWith("---\n")) {
    return {};
  }

  const end = content.indexOf("\n---\n", 4);
  if (end === -1) {
    return {};
  }

  const block = content.slice(4, end);
  const result: { name?: string; description?: string } = {};

  for (const line of block.split("\n")) {
    const nameMatch = line.match(/^name:\s*(.+)$/);
    if (nameMatch) {
      result.name = nameMatch[1].trim().replace(/^["']|["']$/g, "");
      continue;
    }

    const descriptionMatch = line.match(/^description:\s*(.+)$/);
    if (descriptionMatch) {
      result.description = descriptionMatch[1]
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }

  return result;
}

export function extractTitleAndDescription(content: string): {
  title: string;
  description: string;
} {
  const frontmatter = parseSimpleFrontmatter(content);
  const withoutFrontmatter = stripFrontmatter(content);
  const lines = withoutFrontmatter.split("\n");

  let title = frontmatter.name ?? "";
  for (const line of lines) {
    const match = line.match(/^#\s+(.+)$/);
    if (match) {
      title = match[1].trim();
      break;
    }
  }

  if (frontmatter.description) {
    return {
      title: title || "Untitled design system",
      description: frontmatter.description.slice(0, 280),
    };
  }

  const descriptionLines: string[] = [];
  let inDescription = false;

  for (const line of lines) {
    if (line.startsWith("# ")) {
      inDescription = true;
      continue;
    }
    if (inDescription) {
      if (line.startsWith("## ") || line.startsWith("---")) {
        break;
      }
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith(">")) {
        descriptionLines.push(trimmed);
      }
      if (descriptionLines.join(" ").length > 240) {
        break;
      }
    }
  }

  return {
    title: title || "Untitled design system",
    description: descriptionLines.join(" ").slice(0, 280),
  };
}

export function stripFrontmatter(content: string): string {
  if (!content.startsWith("---\n")) {
    return content;
  }

  const end = content.indexOf("\n---\n", 4);
  if (end === -1) {
    return content;
  }

  return content.slice(end + 5);
}

export function sectionKeywords(): string[] {
  return [
    "visual theme",
    "color",
    "typography",
    "component",
    "layout",
    "elevation",
    "depth",
    "responsive",
    "agent prompt",
    "do's and don'ts",
  ];
}
