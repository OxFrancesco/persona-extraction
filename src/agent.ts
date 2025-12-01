import { 
  getUserInfo, 
  fetchTweetsInBatches, 
  type TweetWithEngagement 
} from "./twitter";
import { 
  saveUser, 
  saveTweet, 
  savePersonality, 
  type User, 
  type Tweet 
} from "./db";

function log(category: string, message: string, data?: unknown) {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${category}] ${message}`);
  if (data !== undefined) {
    if (typeof data === "string" && data.length > 500) {
      console.log(data.substring(0, 500) + "...[truncated]");
    } else {
      console.log(typeof data === "string" ? data : JSON.stringify(data, null, 2));
    }
  }
}

export function getModel(): string {
  return process.env.AI_MODEL || "anthropic/claude-sonnet-4";
}

export function getOpenRouterKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    throw new Error("OPENROUTER_API_KEY environment variable is not set");
  }
  return key;
}

export async function callOpenRouter(messages: Array<{ role: string; content: string }>): Promise<string> {
  const model = getModel();
  
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${getOpenRouterKey()}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://github.com/persona-extraction",
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: 4096,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenRouter error: ${response.status} - ${text}`);
  }

  const data = await response.json() as { 
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  
  if (data.error) {
    throw new Error(`OpenRouter API error: ${data.error.message}`);
  }
  
  return data.choices?.[0]?.message?.content || "";
}

interface BatchPersonality {
  batchNumber: number;
  traits: string[];
  topics: string[];
  tone: string;
  analysis: string;
  highEngagementInsights: string;
}

function formatTweetsForAnalysis(tweets: TweetWithEngagement[]): string {
  return tweets.map(t => {
    const engagement = t.engagementRank === "high" 
      ? "🔥 HIGH ENGAGEMENT" 
      : t.engagementRank === "medium" 
        ? "📊 MEDIUM" 
        : "📉 LOW";
    
    return `[${engagement} | ❤️${t.likeCount} 🔄${t.retweetCount} 💬${t.replyCount}]
${t.text}`;
  }).join("\n---\n");
}

const BATCH_ANALYSIS_PROMPT = `Analyze these tweets to extract personality insights.

IMPORTANT: HIGH ENGAGEMENT tweets (🔥) reveal content that resonates most - weight these heavily.

Extract:
1. Personality traits (specific, e.g., "analytically minded", "provocatively humorous")
2. Common topics and interests
3. Communication tone and style
4. Insights from high-engagement content

Respond in JSON format:
\`\`\`json
{
  "traits": ["trait1", "trait2"],
  "topics": ["topic1", "topic2"],
  "tone": "description of overall tone",
  "analysis": "2-3 paragraph analysis",
  "highEngagementInsights": "What patterns emerge from their most engaging content?"
}
\`\`\``;

const MERGE_PROMPT = `Merge these personality analyses into one comprehensive profile.

Analyzed {batchCount} batches (~{tweetCount} tweets total).

Tasks:
1. Identify consistent traits across batches (core personality)
2. Weight high-engagement insights heavily
3. Consolidate topics into main themes
4. Synthesize communication tone
5. Write comprehensive personality profile

Respond in JSON:
\`\`\`json
{
  "traits": ["trait1", "trait2"],
  "topics": ["topic1", "topic2"],
  "tone": "comprehensive tone description",
  "analysis": "4-5 paragraph personality profile"
}
\`\`\``;

function parseJsonResponse<T>(text: string): T | null {
  const jsonMatch = text.match(/```json\s*([\s\S]*?)```/);
  if (jsonMatch?.[1]) {
    try {
      return JSON.parse(jsonMatch[1].trim());
    } catch (e) {
      log("ERROR", "Failed to parse JSON", e);
    }
  }
  // Try parsing the whole text as JSON
  try {
    return JSON.parse(text.trim());
  } catch {
    return null;
  }
}

async function analyzeBatch(
  tweets: TweetWithEngagement[],
  batchNumber: number,
  userName: string
): Promise<BatchPersonality | null> {
  log("BATCH", `Analyzing batch ${batchNumber} (${tweets.length} tweets, ${tweets.filter(t => t.engagementRank === "high").length} high-engagement)...`);
  
  const formattedTweets = formatTweetsForAnalysis(tweets);
  
  const response = await callOpenRouter([
    { role: "system", content: `You are analyzing Twitter user @${userName}'s personality.` },
    { role: "user", content: `${BATCH_ANALYSIS_PROMPT}\n\n=== TWEETS (Batch ${batchNumber}) ===\n\n${formattedTweets}` }
  ]);
  
  log("AI", `Batch ${batchNumber} response (${response.length} chars)`);
  
  const parsed = parseJsonResponse<Omit<BatchPersonality, "batchNumber">>(response);
  
  if (parsed) {
    log("BATCH", `Batch ${batchNumber} parsed: ${parsed.traits.length} traits, ${parsed.topics.length} topics`);
    return { ...parsed, batchNumber };
  }
  
  log("ERROR", `Failed to parse batch ${batchNumber} response`);
  return null;
}

async function mergePersonalities(
  batchAnalyses: BatchPersonality[],
  totalTweets: number,
  userName: string
): Promise<{ traits: string[]; topics: string[]; tone: string; analysis: string } | null> {
  log("MERGE", `Merging ${batchAnalyses.length} batch analyses...`);
  
  const batchSummaries = batchAnalyses.map(b => `
=== Batch ${b.batchNumber} ===
Traits: ${b.traits.join(", ")}
Topics: ${b.topics.join(", ")}
Tone: ${b.tone}
High Engagement Insights: ${b.highEngagementInsights}
Analysis: ${b.analysis}
`).join("\n");

  const prompt = MERGE_PROMPT
    .replace("{batchCount}", String(batchAnalyses.length))
    .replace("{tweetCount}", String(totalTweets));
  
  const response = await callOpenRouter([
    { role: "system", content: `You are creating a final personality profile for @${userName}.` },
    { role: "user", content: `${prompt}\n\n=== BATCH ANALYSES ===\n${batchSummaries}` }
  ]);
  
  log("AI", `Merge response (${response.length} chars)`);
  
  return parseJsonResponse(response);
}

export async function extractPersonality(userName: string): Promise<string> {
  const model = getModel();
  log("CONFIG", `Model: ${model}`);
  log("CONFIG", `Target: @${userName}`);
  log("CONFIG", `Strategy: Fetch 500 tweets in batches of 50, analyze each, merge results`);
  
  // Step 1: Fetch user info
  log("FETCH", "Fetching user info...");
  const twitterUser = await getUserInfo(userName);
  
  const user: User = {
    id: twitterUser.id,
    username: twitterUser.userName,
    name: twitterUser.name,
    description: twitterUser.description,
    followers: twitterUser.followers,
    following: twitterUser.following,
    location: twitterUser.location,
    created_at: twitterUser.createdAt,
  };
  saveUser(user);
  log("FETCH", `User: ${user.name} (@${user.username}) - ${user.followers} followers`);
  
  // Step 2: Fetch and analyze tweets in batches
  const batchAnalyses: BatchPersonality[] = [];
  let totalTweets = 0;
  
  log("FETCH", "Fetching tweets (target: 500)...");
  
  for await (const batch of fetchTweetsInBatches(userName, 500, 50)) {
    log("BATCH", `Received batch ${batch.batchNumber}: ${batch.tweets.length} tweets`);
    
    // Save tweets to DB
    for (const tweet of batch.tweets) {
      const dbTweet: Tweet = {
        id: tweet.id,
        user_id: user.id,
        text: tweet.text,
        like_count: tweet.likeCount,
        retweet_count: tweet.retweetCount,
        reply_count: tweet.replyCount,
        view_count: tweet.viewCount,
        quote_count: tweet.quoteCount,
        engagement_score: tweet.engagementScore,
        engagement_rank: tweet.engagementRank,
        created_at: tweet.createdAt,
      };
      saveTweet(dbTweet);
    }
    
    totalTweets += batch.tweets.length;
    
    // Analyze this batch
    const analysis = await analyzeBatch(batch.tweets, batch.batchNumber, userName);
    
    if (analysis) {
      batchAnalyses.push(analysis);
      
      // Save batch personality to DB
      savePersonality(
        user.id,
        analysis.analysis,
        analysis.traits,
        analysis.topics,
        analysis.tone,
        analysis.batchNumber,
        false
      );
    }
    
    if (!batch.hasMore) {
      log("FETCH", `Done fetching. Total: ${totalTweets} tweets`);
      break;
    }
  }
  
  if (batchAnalyses.length === 0) {
    throw new Error("No batch analyses completed");
  }
  
  // Step 3: Merge all batch analyses
  const merged = await mergePersonalities(batchAnalyses, totalTweets, userName);
  
  if (!merged) {
    throw new Error("Failed to merge personality analyses");
  }
  
  // Save merged personality
  const mergedPersonalityId = savePersonality(
    user.id,
    merged.analysis,
    merged.traits,
    merged.topics,
    merged.tone,
    undefined,
    true
  );
  
  log("DONE", "Personality extraction complete!");
  
  // Generate markdown content
  const timestamp = new Date().toISOString();
  const markdownContent = `# Personality Profile: ${user.name} (@${user.username})

> Generated: ${timestamp}
> Model: ${getModel()}

## Overview
- **User ID:** ${user.id}
- **Analyzed:** ${totalTweets} tweets across ${batchAnalyses.length} batches
- **Followers:** ${(user.followers ?? 0).toLocaleString()} | **Following:** ${(user.following ?? 0).toLocaleString()}
- **Location:** ${user.location || "Not specified"}
- **Bio:** ${user.description || "No bio"}

## Database References
- **User Table:** \`users\` WHERE id = '${user.id}'
- **Tweets Table:** \`tweets\` WHERE user_id = '${user.id}' (${totalTweets} records)
- **Merged Personality:** \`personalities\` WHERE id = ${mergedPersonalityId}
- **Batch Analyses:** \`personalities\` WHERE user_id = '${user.id}' AND is_merged = 0 (${batchAnalyses.length} records)

### SQL Queries
\`\`\`sql
-- Get user info
SELECT * FROM users WHERE id = '${user.id}';

-- Get all tweets ordered by engagement
SELECT * FROM tweets WHERE user_id = '${user.id}' ORDER BY engagement_score DESC;

-- Get top 20 high-engagement tweets
SELECT * FROM tweets WHERE user_id = '${user.id}' AND engagement_rank = 'high' ORDER BY engagement_score DESC LIMIT 20;

-- Get merged personality profile
SELECT * FROM personalities WHERE id = ${mergedPersonalityId};

-- Get all batch analyses
SELECT * FROM personalities WHERE user_id = '${user.id}' AND is_merged = 0 ORDER BY batch_number;
\`\`\`

## Personality Traits
${merged.traits.map(t => `- ${t}`).join("\n")}

## Common Topics
${merged.topics.map(t => `- ${t}`).join("\n")}

## Communication Tone
${merged.tone}

## Full Analysis
${merged.analysis}

---

## Batch Analysis Summary

| Batch | Tweets | Traits | Topics |
|-------|--------|--------|--------|
${batchAnalyses.map(b => `| ${b.batchNumber} | ~20 | ${b.traits.length} | ${b.topics.length} |`).join("\n")}

## High Engagement Insights (by batch)
${batchAnalyses.map(b => `
### Batch ${b.batchNumber}
${b.highEngagementInsights}
`).join("\n")}
`;

  // Save to markdown file
  const outputDir = "./personas";
  const fileName = `${userName}_${new Date().toISOString().split("T")[0]}.md`;
  const filePath = `${outputDir}/${fileName}`;
  
  // Create directory if it doesn't exist
  await Bun.write(`${outputDir}/.gitkeep`, "");
  await Bun.write(filePath, markdownContent);
  
  log("FILE", `Saved personality profile to ${filePath}`);
  
  return markdownContent;
}
