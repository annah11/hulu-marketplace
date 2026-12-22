/** Reference data for `npm run db:seed`. Categories are real platform data; shops/products are demo data. */

export const CATEGORIES = [
  { slug: "fashion", nameEn: "Fashion", nameAm: "ፋሽን", icon: "shirt", aliases: ["clothes", "clothing", "ልብስ", "libs"], sortOrder: 1 },
  { slug: "traditional-clothing", nameEn: "Traditional Clothing", nameAm: "ባህላዊ ልብስ", icon: "sparkles", aliases: ["habesha", "ሀበሻ", "kemis", "netela"], sortOrder: 2, parent: "fashion" },
  { slug: "shoes", nameEn: "Shoes", nameAm: "ጫማዎች", icon: "footprints", aliases: ["footwear", "ጫማ", "chama"], sortOrder: 3 },
  { slug: "bags-accessories", nameEn: "Bags & Accessories", nameAm: "ቦርሳ እና መለዋወጫዎች", icon: "shopping-bag", aliases: ["bag", "borsa", "jewelry"], sortOrder: 4 },
  { slug: "coffee-tea", nameEn: "Coffee & Tea", nameAm: "ቡና እና ሻይ", icon: "coffee", aliases: ["buna", "coffee", "shay"], sortOrder: 5 },
  { slug: "food-spices", nameEn: "Food & Spices", nameAm: "ምግብ እና ቅመማ ቅመም", icon: "wheat", aliases: ["berbere", "shiro", "teff", "honey"], sortOrder: 6 },
  { slug: "electronics", nameEn: "Electronics", nameAm: "ኤሌክትሮኒክስ", icon: "smartphone", aliases: ["phone", "ስልክ", "laptop"], sortOrder: 7 },
  { slug: "home-kitchen", nameEn: "Home & Kitchen", nameAm: "ቤት እና ማድቤት", icon: "home", aliases: ["furniture", "jebena", "mesob"], sortOrder: 8 },
  { slug: "beauty", nameEn: "Beauty & Care", nameAm: "ውበት እና እንክብካቤ", icon: "sparkle", aliases: ["cosmetics", "shito", "perfume"], sortOrder: 9 },
  { slug: "books-stationery", nameEn: "Books & Stationery", nameAm: "መጽሐፍት እና የጽህፈት መሳሪያ", icon: "book-open", aliases: ["book", "መጽሐፍ"], sortOrder: 10 },
] as const;

export const DEMO_SELLERS = [
  { email: "alem.fashion@mnalesh.local", name: "Alem Tesfaye", shopName: "Alem Fashion", city: "Addis Ababa", phone: "0911223344", description: "Handwoven Habesha clothing from Shiro Meda weavers." },
  { email: "yirga.roasters@mnalesh.local", name: "Dawit Bekele", shopName: "Yirgacheffe Roasters", city: "Hawassa", phone: "0922334455", description: "Single-origin coffee roasted to order." },
  { email: "techzone@mnalesh.local", name: "Hana Girma", shopName: "TechZone ET", city: "Addis Ababa", phone: "0933445566", description: "Phones, laptops and accessories with warranty." },
] as const;

type DemoProduct = {
  seller: number;
  category: string;
  name: string;
  nameAm: string;
  description: string;
  descriptionAm?: string;
  price: number;
  compareAt?: number;
  stock: number;
  keywords?: string[];
  aliases?: string[];
};

export const DEMO_PRODUCTS: DemoProduct[] = [
  { seller: 0, category: "traditional-clothing", name: "Handwoven Habesha Kemis", nameAm: "የሀበሻ ቀሚስ", description: "Cotton Habesha kemis with hand-embroidered tibeb border. Made in Addis Ababa.", descriptionAm: "በእጅ የተጠለፈ ጥበብ ያለው የጥጥ የሀበሻ ቀሚስ።", price: 4500, compareAt: 5200, stock: 12, keywords: ["dress", "traditional"], aliases: ["qemis"] },
  { seller: 0, category: "traditional-clothing", name: "Netela Shawl", nameAm: "ነጠላ", description: "Light cotton netela with a colourful woven edge, perfect for holidays.", price: 1200, stock: 30, keywords: ["scarf", "shawl"] },
  { seller: 0, category: "shoes", name: "Leather Sandals", nameAm: "የቆዳ ጫማ", description: "Comfortable handmade leather sandals with a cushioned sole.", descriptionAm: "ምቹ በእጅ የተሰራ የቆዳ ጫማ።", price: 1850, stock: 20, keywords: ["sandal", "leather"] },
  { seller: 0, category: "shoes", name: "Kids Canvas Sneakers", nameAm: "የልጆች ጫማ", description: "Durable canvas sneakers for children, sizes 28–35.", price: 950, stock: 40, keywords: ["sneakers", "kids"] },
  { seller: 0, category: "bags-accessories", name: "Leather Crossbody Bag", nameAm: "የቆዳ ቦርሳ", description: "Genuine leather crossbody bag with adjustable strap.", price: 2300, compareAt: 2800, stock: 8 },
  { seller: 1, category: "coffee-tea", name: "Yirgacheffe Coffee Beans 1kg", nameAm: "የይርጋጨፌ ቡና 1 ኪሎ", description: "Washed Yirgacheffe Grade 1 beans, medium roast, floral and citrus notes.", descriptionAm: "ደረጃ 1 የይርጋጨፌ ቡና፣ መካከለኛ ቁሌት።", price: 1600, stock: 50, keywords: ["arabica", "beans"] },
  { seller: 1, category: "coffee-tea", name: "Clay Jebena", nameAm: "ጀበና", description: "Traditional black clay coffee pot for a proper coffee ceremony.", price: 650, stock: 25, keywords: ["coffee pot", "ceremony"] },
  { seller: 1, category: "food-spices", name: "Berbere Spice 500g", nameAm: "በርበሬ 500 ግራም", description: "Sun-dried, stone-ground berbere blend from Gojjam.", price: 480, stock: 60, keywords: ["spice", "chili"] },
  { seller: 1, category: "food-spices", name: "Shiro Powder 1kg", nameAm: "ሽሮ 1 ኪሎ", description: "Roasted chickpea shiro, mildly spiced.", price: 420, stock: 3 },
  { seller: 1, category: "food-spices", name: "Natural White Honey", nameAm: "ነጭ ማር", description: "Raw white honey from Tigray highlands, 1kg jar.", price: 900, stock: 0 },
  { seller: 2, category: "electronics", name: "Samsung Galaxy A15", nameAm: "ሳምሰንግ ጋላክሲ ኤ15", description: "6.5\" display, 128GB storage, dual SIM. 1-year local warranty.", price: 21500, compareAt: 23999, stock: 7, keywords: ["smartphone", "mobile", "android"] },
  { seller: 2, category: "electronics", name: "Wireless Earbuds Pro", nameAm: "ገመድ አልባ የጆሮ ማዳመጫ", description: "Bluetooth 5.3 earbuds with noise cancelling and 24h battery case.", price: 2900, stock: 15, keywords: ["headphones", "bluetooth"] },
  { seller: 2, category: "electronics", name: "65W USB-C Laptop Charger", nameAm: "የላፕቶፕ ቻርጀር", description: "Universal USB-C PD charger for laptops and phones.", price: 1450, stock: 22, keywords: ["adapter", "power"] },
];
