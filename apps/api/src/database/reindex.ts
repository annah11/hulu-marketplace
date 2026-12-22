/** Rebuild Product.normalizedSearchText for every product (after dictionary/indexer changes). */
import { db } from "@mnalesh/database";
import { reindexAll } from "../modules/search/search.service";

reindexAll()
  .then((n) => console.log(`Reindexed ${n} products`))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
