import type { Prisma, TransactionType } from "@prisma/client";

type Category = { id: string; name: string; parentCategoryId: string | null };
type TypedCategory = Category & { transactionType: TransactionType };

export type TypedCategoryOption = { id: string; name: string; transactionType: TransactionType };

export const categoryTypes = ["expense", "income", "investment", "transfer", "reimbursement", "adjustment", "unknown"] as const satisfies readonly TransactionType[];

export function isCategoryType(type: string): type is (typeof categoryTypes)[number] {
  return categoryTypes.some((value) => value === type);
}

export function categoryTypeForTransaction(type: TransactionType): TransactionType {
  // Refunds and split settlements can reduce the original spending category.
  return type === "refund" || type === "split_settlement" ? "expense" : type;
}

export function categoryTypeWhere(type: TransactionType): Prisma.CategoryWhereInput {
  const transactionType = categoryTypeForTransaction(type);
  return {
    OR: [
      { parentCategoryId: null, transactionType },
      { parentCategory: { active: true, transactionType } }
    ]
  };
}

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

export function typedCategoryOptions(categories: TypedCategory[]): TypedCategoryOption[] {
  const parents = new Map(categories.filter(({ parentCategoryId }) => !parentCategoryId)
    .map(({ id, transactionType }) => [id, transactionType]));
  return categoryPaths(categories).flatMap(({ id, path, parentCategoryId }) => {
    const transactionType = parents.get(parentCategoryId ?? id);
    return transactionType ? [{ id, name: path, transactionType }] : [];
  });
}

export function categoriesForType(categories: TypedCategoryOption[], type: TransactionType) {
  return categories.filter(({ transactionType }) => transactionType === categoryTypeForTransaction(type));
}
