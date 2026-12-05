"use client";

import { useEffect, useState, useMemo } from "react";
import Fuse from "fuse.js";
import type { RecipeSummary } from "@/lib/types";
import RecipeCard from "./RecipeCard";
import SearchBar from "./SearchBar";
import CategoryFilter from "./CategoryFilter";

interface RecipeGridProps {
  recipes: RecipeSummary[];
  categories: string[];
  initialQuery?: string;
  initialCategory?: string | null;
}

export default function RecipeGrid({
  recipes,
  categories,
  initialQuery = "",
  initialCategory = null,
}: RecipeGridProps) {
  const [query, setQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState<string | null>(initialCategory);

  // Mirror the filters into the URL (no navigation, no history entry) so that
  // opening a recipe and coming Back lands on the same filtered list.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (query) params.set("q", query);
    else params.delete("q");
    if (activeCategory) params.set("cat", activeCategory);
    else params.delete("cat");

    const search = params.toString();
    const url = `${window.location.pathname}${search ? `?${search}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, "", url);
    }
  }, [query, activeCategory]);

  const fuse = useMemo(
    () =>
      new Fuse(recipes, {
        keys: [
          { name: "title", weight: 2 },
          { name: "categories", weight: 1.5 },
          { name: "notes", weight: 1 },
        ],
        threshold: 0.35,
        minMatchCharLength: 2,
      }),
    [recipes]
  );

  const searched = query ? fuse.search(query).map((r) => r.item) : recipes;

  const filtered = activeCategory
    ? searched.filter((r) => r.categories?.includes(activeCategory))
    : searched;

  return (
    <div className="space-y-4">
      <SearchBar value={query} onChange={setQuery} />
      {categories.length > 0 && (
        <CategoryFilter
          categories={categories}
          active={activeCategory}
          onSelect={setActiveCategory}
        />
      )}

      {filtered.length === 0 ? (
        <div className="text-center py-16 text-stone-400">
          <p className="text-lg">No recipes found</p>
          <p className="text-sm mt-1">Try a different search or category</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((recipe) => (
            <RecipeCard key={recipe.id} recipe={recipe} />
          ))}
        </div>
      )}
    </div>
  );
}
