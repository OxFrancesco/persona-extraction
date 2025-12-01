import { extractPersonality } from "./src/agent";

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log("Usage: bun run index.ts <twitter_username>");
    console.log("Example: bun run index.ts elonmusk");
    process.exit(1);
  }

  const userName = args[0]!.replace("@", "");
  
  console.log(`\nExtracting personality for @${userName}...\n`);
  
  try {
    const analysis = await extractPersonality(userName);
    console.log("\n=== Personality Analysis ===\n");
    console.log(analysis);
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

main();