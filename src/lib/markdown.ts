import { remark } from "remark";
import html from "remark-html";
import type { IngredientGroup } from "./types";

export async function markdownToHtml(markdown: string): Promise<string> {
  const result = await remark().use(html, { sanitize: false }).process(markdown);
  return result.toString();
}

/**
 * Render ingredient groups as the markdown stored on the recipe: a bullet per
 * ingredient, with each group's heading (when the source had one) above its
 * own bullets as a level-4 heading. An untitled group contributes bullets only,
 * so a recipe with no sub-headings stores exactly the plain list it used to.
 */
export function ingredientGroupsToMarkdown(groups: IngredientGroup[]): string {
  return groups
    .filter((group) => group.items.length > 0)
    .map((group) => {
      const bullets = group.items.map((item) => `- ${item}`).join("\n");
      return group.title ? `#### ${group.title}\n\n${bullets}` : bullets;
    })
    .join("\n\n");
}
