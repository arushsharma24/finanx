type Category = { id: string; name: string; parentCategoryId: string | null };

export const categoryWithParent = {
  include: { parentCategory: { select: { name: true } } }
} as const;

export function categoryLabel(category?: { name: string; parentCategory?: { name: string } | null } | null) {
  if (!category) return undefined;
  return category.parentCategory ? category.parentCategory.name + " › " + category.name : category.name;
}

export function categoryPaths<T extends Category>(categories: T[]) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return categories.map((category) => {
    const names = [category.name];
    const seen = new Set([category.id]);
    let parentId = category.parentCategoryId;
    while (parentId && !seen.has(parentId)) {
      const parent = byId.get(parentId);
      if (!parent) break;
      names.unshift(parent.name);
      seen.add(parent.id);
      parentId = parent.parentCategoryId;
    }
    return { ...category, path: names.join(" › ") };
  });
}

export function categoryOptions<T extends Category>(categories: T[]) {
  return categoryPaths(categories)
    .sort((a, b) => a.path.localeCompare(b.path, "en"))
    .map(({ id, path }) => ({ id, name: path }));
}
