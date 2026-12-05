export interface Recipe {
  id: string;
  slug: string;
  title: string;
  source_url: string | null;
  image_url: string | null;
  categories: string[];
  prep_time: string | null;
  cook_time: string | null;
  notes: string | null;
  ingredients: string | null;
  instructions: string | null;
  date_added: string | null;
  created_at: string | null;
}

export type RecipeSummary = Omit<Recipe, "ingredients" | "instructions">;

/**
 * One block of ingredients. Recipes that split their ingredient list under
 * headings ("Sauce", "Toppings", "Dough") produce one group per heading;
 * `title` is null for ingredients listed without a heading.
 */
export interface IngredientGroup {
  title: string | null;
  items: string[];
}

export interface ExtractedRecipe {
  title: string;
  image_url: string | null;
  categories: string[];
  prep_time: string | null;
  cook_time: string | null;
  ingredients: IngredientGroup[];
  instructions: string[];
}

export type MealSlot = "breakfast" | "lunch" | "dinner";

export interface MealPlanEntry {
  id: string;
  user_email: string;
  recipe_slug: string;
  date: string;
  slot: MealSlot;
  created_at: string | null;
}

export interface MealPlanEntryWithRecipe extends MealPlanEntry {
  recipe: {
    slug: string;
    title: string;
    image_url: string | null;
  } | null;
}
