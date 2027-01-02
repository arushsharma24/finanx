import { spendingGroups } from "../src/lib/finance/spending-categories";
import {
  AccountType,
  MatchType,
  MonthlyAdjustmentView,
  PrismaClient,
  SharedAdjustmentType,
  TransactionDirection,
  TransactionType
} from "@prisma/client";

const prisma = new PrismaClient();

const aprilStart = new Date("2026-04-01T00:00:00.000Z");
const aprilEnd = new Date("2026-04-30T23:59:59.999Z");

const targets = [
  { name: "Home › Rent", expectedMonthlyAmount: 18000, color: "#0f766e" },
  { name: "Food delivery", expectedMonthlyAmount: 8000, color: "#f97316" },
  { name: "Dining", expectedMonthlyAmount: 6000, color: "#fb923c" },
  { name: "Groceries", expectedMonthlyAmount: 8000, color: "#65a30d" },
  { name: "Transport", expectedMonthlyAmount: 4000, color: "#0f766e" },
  { name: "Entertainment › Alcohol & tobacco", expectedMonthlyAmount: 2500, color: "#dc2626" },
  { name: "Shopping › Clothing", expectedMonthlyAmount: 7000, color: "#2563eb" },
  { name: "Shopping › Personal gear", expectedMonthlyAmount: 6000, color: "#7c3aed" },
  { name: "Home › Decor & furniture", expectedMonthlyAmount: 5000, color: "#b45309" },
  { name: "Home › Household help", expectedMonthlyAmount: 3000, color: "#0891b2" },
  { name: "Utilities", expectedMonthlyAmount: 2500, color: "#0ea5e9" },
  { name: "Entertainment › Movies", expectedMonthlyAmount: 2000, color: "#db2777" },
  { name: "Travel", expectedMonthlyAmount: 5000, color: "#0284c7" },
  { name: "Health", expectedMonthlyAmount: 2500, color: "#059669" },
  { name: "Gifts › Family", expectedMonthlyAmount: 4000, color: "#7c2d12" },
  { name: "Subscriptions", expectedMonthlyAmount: 1500, color: "#4f46e5" },
  { name: "Other", expectedMonthlyAmount: 10000, color: "#64748b" }
];

const accounts = [
  { name: "HDFC Millennia Credit Card", type: AccountType.credit_card, institution: "HDFC", last4: "0001" },
  { name: "HDFC RuPay Credit Card", type: AccountType.credit_card, institution: "HDFC", last4: "0002" },
  { name: "Amazon ICICI Credit Card", type: AccountType.credit_card, institution: "ICICI", last4: "0003" },
  { name: "ICICI Credit Cards", type: AccountType.credit_card, institution: "ICICI", last4: "0004" },
  { name: "HDFC Bank Account", type: AccountType.bank_account, institution: "HDFC", last4: "1234" },
  { name: "Cash", type: AccountType.cash, institution: "Cash" },
  { name: "Splitwise", type: AccountType.splitwise, institution: "Splitwise" },
  { name: "Zerodha", type: AccountType.investment, institution: "Zerodha" },
  { name: "SIP", type: AccountType.investment, institution: "Mutual Fund" },
  { name: "INDMoney US", type: AccountType.investment, institution: "INDMoney" }
];

const ruleSeeds = [
  ["ZOMATO", "Food delivery"],
  ["SWIGGY", "Food delivery"],
  ["AMAZON NOW", "Groceries"],
  ["BLINKIT", "Groceries"],
  ["ZEPTO", "Groceries"],
  ["HPCL", "Transport"],
  ["BPCL", "Transport"],
  ["INDIAN OIL", "Transport"],
  ["PVR", "Entertainment › Movies"],
  ["INOX", "Entertainment › Movies"],
  ["MEESHO", "Home › Decor & furniture"],
  ["RENT", "Home › Rent"],
  ["MAID", "Home › Household help"],
  ["LIQUOR", "Entertainment › Alcohol & tobacco"],
  ["WINE", "Entertainment › Alcohol & tobacco"],
  ["SMOKE", "Entertainment › Alcohol & tobacco"],
] as const;

async function main() {
  await prisma.transaction.deleteMany();
  await prisma.sharedAdjustment.deleteMany();
  await prisma.monthlyAdjustment.deleteMany();
  await prisma.categorizationRule.deleteMany();
  await prisma.importTemplate.deleteMany();
  await prisma.statementImport.deleteMany();
  await prisma.category.deleteMany();
  await prisma.account.deleteMany();

  const accountRecords = await Promise.all(
    accounts.map((account) =>
      prisma.account.create({
        data: account
      })
    )
  );

  const categoryByName = new Map<string, { id: string }>();
  for (const [parent, children] of Object.entries(spendingGroups)) {
    for (const name of [parent, ...children]) {
      const path = name === parent ? name : parent + " › " + name;
      const target = targets.find((item) => item.name === path);
      const category = await prisma.category.create({
        data: {
          name, parentCategoryId: name === parent ? null : categoryByName.get(parent)!.id,
          expectedMonthlyAmount: target?.expectedMonthlyAmount, color: target?.color
        }
      });
      categoryByName.set(path, category);
    }
  }
  await prisma.category.create({ data: { name: "Dividends", transactionType: TransactionType.income } });
  const accountByName = new Map(accountRecords.map((account) => [account.name, account]));

  await Promise.all(
    ruleSeeds.map(([matchText, categoryName], index) =>
      prisma.categorizationRule.create({
        data: {
          name: `${matchText} -> ${categoryName}`,
          matchText: matchText.toLowerCase(),
          matchType: MatchType.contains,
          categoryId: categoryByName.get(categoryName)!.id,
          transactionType: TransactionType.expense,
          priority: index + 1
        }
      })
    )
  );

  await prisma.monthlyAdjustment.createMany({
    data: [
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.summary,
        label: "Salary",
        amount: 201251,
        direction: TransactionDirection.inflow,
        transactionType: TransactionType.income
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.summary,
        label: "Reimbursements",
        amount: 6502,
        direction: TransactionDirection.inflow,
        transactionType: TransactionType.reimbursement
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.summary,
        label: "Expenses",
        amount: 86161.42,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.summary,
        label: "SIP",
        amount: 52000,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.investment
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.summary,
        label: "Zerodha",
        amount: 60000,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.investment
      }
    ]
  });

  await prisma.monthlyAdjustment.createMany({
    data: [
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.category,
        label: "Rent",
        amount: 18000,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        categoryId: categoryByName.get("Home › Rent")!.id
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.category,
        label: "Home",
        amount: 30000,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        categoryId: categoryByName.get("Home › Decor & furniture")!.id
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.category,
        label: "Other April Spend",
        amount: 38161.42,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        categoryId: categoryByName.get("Other")!.id
      }
    ]
  });

  await prisma.monthlyAdjustment.createMany({
    data: [
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.source,
        label: "Amazon ICICI",
        amount: 5114.42,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        accountId: accountByName.get("Amazon ICICI Credit Card")!.id
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.source,
        label: "HDFC Millennia",
        amount: 16315,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        accountId: accountByName.get("HDFC Millennia Credit Card")!.id
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.source,
        label: "HDFC RuPay",
        amount: 10213,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        accountId: accountByName.get("HDFC RuPay Credit Card")!.id
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.source,
        label: "UPI",
        amount: 10385,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        accountId: accountByName.get("HDFC Bank Account")!.id
      },
      {
        monthStart: aprilStart,
        monthEnd: aprilEnd,
        view: MonthlyAdjustmentView.source,
        label: "Cash",
        amount: 5000,
        direction: TransactionDirection.outflow,
        transactionType: TransactionType.expense,
        accountId: accountByName.get("Cash")!.id
      }
    ]
  });

  await prisma.sharedAdjustment.create({
    data: {
      monthStart: aprilStart,
      monthEnd: aprilEnd,
      description: "April Splitwise receivable adjustment",
      amount: 8866,
      adjustmentType: SharedAdjustmentType.reduce_expense,
      categoryId: categoryByName.get("Other")!.id,
      notes: "Seeded from prompt monthly summary."
    }
  });

  await prisma.importTemplate.createMany({
    data: [
      {
        name: "Standard debit-credit layout",
        mappingJson: JSON.stringify({
          date: "date",
          description: "description",
          debit: "debit",
          credit: "credit",
          amount: null
        })
      },
      {
        name: "Single amount layout",
        mappingJson: JSON.stringify({
          date: "date",
          description: "description",
          debit: null,
          credit: null,
          amount: "amount",
          direction: "direction"
        })
      }
    ]
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
