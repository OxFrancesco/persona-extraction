import { runUnmasker } from "./src/unmask_agent";

async function main() {
  try {
    await runUnmasker();
  } catch (error) {
    console.error("Error running unmasker:", error);
    process.exit(1);
  }
}

main();
