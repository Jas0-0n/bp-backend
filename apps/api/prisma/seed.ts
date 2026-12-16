import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const LEGACY_FLAT_CATEGORIES = ['飲品', '糧油雜貨', '日用品', '冷凍食品', '個人護理'];

async function upsertCategory(params: {
  name: string;
  parentId: string | null;
  parentPath: string;
  level: number;
  sortOrder: number;
  color: string;
}) {
  const existing = await prisma.category.findFirst({
    where: {
      name: params.name,
      parentId: params.parentId,
    },
  });

  if (existing) {
    const expectedPath = `${params.parentPath}${existing.id}/`;
    return prisma.category.update({
      where: { id: existing.id },
      data: {
        level: params.level,
        sortOrder: params.sortOrder,
        color: params.color,
        path: expectedPath,
      },
    });
  }

  const created = await prisma.category.create({
    data: {
      name: params.name,
      parentId: params.parentId,
      level: params.level,
      sortOrder: params.sortOrder,
      color: params.color,
      path: '/',
    },
  });

  return prisma.category.update({
    where: { id: created.id },
    data: {
      path: `${params.parentPath}${created.id}/`,
    },
  });
}

async function main() {
  // 1. Clean up Stage 1 placeholder flat categories if unused
  for (const name of LEGACY_FLAT_CATEGORIES) {
    const oldCat = await prisma.category.findFirst({
      where: { name, parentId: null },
      include: { _count: { select: { products: true, children: true } } },
    });
    if (oldCat && oldCat._count.products === 0 && oldCat._count.children === 0) {
      await prisma.category.delete({ where: { id: oldCat.id } });
    }
  }

  // 2. Seed default HKTV Mall merchant store
  const store = await prisma.store.upsert({
    where: { merchantCode: 'S2776001' },
    update: { name: '飲勝 Wine & Spirits' },
    create: {
      platform: 'HKTVMALL',
      merchantCode: 'S2776001',
      name: '飲勝 Wine & Spirits',
    },
  });
  console.log(`Seeded store: ${store.merchantCode} - ${store.name}`);

  // 3. Seed HKTV Mall 3-level category tree
  const supermarket = await upsertCategory({
    name: '超級市場',
    parentId: null,
    parentPath: '/',
    level: 1,
    sortOrder: 1,
    color: '#10b981',
  });

  const alcohol = await upsertCategory({
    name: '酒類',
    parentId: supermarket.id,
    parentPath: supermarket.path,
    level: 2,
    sortOrder: 1,
    color: '#8b5cf6',
  });

  await upsertCategory({
    name: '飲品 即沖飲品',
    parentId: supermarket.id,
    parentPath: supermarket.path,
    level: 2,
    sortOrder: 2,
    color: '#0ea5e9',
  });

  await upsertCategory({
    name: '零食 甜品',
    parentId: supermarket.id,
    parentPath: supermarket.path,
    level: 2,
    sortOrder: 3,
    color: '#f59e0b',
  });

  const liquorSubCategories = [
    { name: '紅酒', color: '#be123c' },
    { name: '啤酒', color: '#d97706' },
    { name: '白酒', color: '#ca8a04' },
    { name: '香檳 氣泡酒 Rose', color: '#ec4899' },
    { name: '果酒 甜酒 雞尾酒', color: '#f43f5e' },
    { name: '清酒 米酒 燒酎', color: '#0284c7' },
    { name: '威士忌 烈酒', color: '#b45309' },
    { name: '中國酒', color: '#dc2626' },
    { name: '紹興酒 花雕酒', color: '#9a3412' },
    { name: '茅台 二鍋頭 五糧液', color: '#991b1b' },
  ];

  for (let i = 0; i < liquorSubCategories.length; i++) {
    const sub = liquorSubCategories[i];
    await upsertCategory({
      name: sub.name,
      parentId: alcohol.id,
      parentPath: alcohol.path,
      level: 3,
      sortOrder: i + 1,
      color: sub.color,
    });
  }

  console.log(`Seeded 3-level HKTV Mall category tree (${liquorSubCategories.length} Level-3 liquor categories).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
