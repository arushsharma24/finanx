// Starter catalog for new ledgers. Parents are valid choices on their own.
const meals = ["Solo", "Friends", "Girlfriend", "Family", "Colleagues"] as const;

export const spendingGroups = {
  Home: ["Rent", "Society maintenance", "Household help", "Supplies", "Repairs", "Decor & furniture"],
  Utilities: ["Electricity", "Water & gas", "Mobile", "Internet"],
  Groceries: ["Local shops", "Supermarkets", "Online groceries"],
  Dining: meals,
  "Food delivery": meals,
  Transport: ["Fuel", "Parking & tolls", "Cabs & autos", "Public transit", "Vehicle upkeep"],
  Shopping: ["Clothing", "Footwear & accessories", "Electronics", "Personal gear"],
  "Personal care": ["Haircuts & grooming", "Skincare & toiletries"],
  Health: ["Medicine", "Consultations", "Tests & treatment", "Fitness & sports"],
  Entertainment: ["Movies", "Events & outings", "Hobbies & games", "Alcohol & tobacco"],
  Subscriptions: ["Streaming", "Apps & cloud", "News & reading", "Memberships"],
  Travel: ["Flights", "Trains & buses", "Accommodation", "Tours & activities"],
  Gifts: ["Family", "Girlfriend", "Friends", "Colleagues"],
  Giving: ["Family support", "Donations"],
  "Education & work": ["Courses", "Books", "Work supplies", "Coworking"],
  "Finance & admin": ["Bank & card fees", "Interest paid", "Insurance", "Taxes", "Official fees"],
  Other: []
} as const;

export const spendingPaths = Object.entries(spendingGroups).flatMap(([parent, children]) =>
  [parent, ...children.map((child) => parent + " › " + child)]
);
