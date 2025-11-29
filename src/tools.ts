import { getUserInfo, getAllUserTweets, type TwitterUser, type TwitterTweet } from "./twitter";
import { saveUser, saveTweet, savePersonality, getUserByUsername, getTweetsByUserId, type User, type Tweet } from "./db";

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

export async function handleGetUserInfo(userName: string): Promise<ToolResult> {
  try {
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
    
    return {
      success: true,
      data: {
        id: twitterUser.id,
        username: twitterUser.userName,
        name: twitterUser.name,
        description: twitterUser.description,
        followers: twitterUser.followers,
        following: twitterUser.following,
        location: twitterUser.location,
        isBlueVerified: twitterUser.isBlueVerified,
        statusesCount: twitterUser.statusesCount,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function handleGetUserTweets(
  userName: string,
  maxTweets = 50
): Promise<ToolResult> {
  try {
    const user = getUserByUsername(userName);
    if (!user) {
      return {
        success: false,
        error: `User ${userName} not found in database. Please fetch user info first.`,
      };
    }

    const twitterTweets = await getAllUserTweets(userName, maxTweets);
    
    for (const tweet of twitterTweets) {
      const dbTweet: Tweet = {
        id: tweet.id,
        user_id: user.id,
        text: tweet.text,
        like_count: tweet.likeCount,
        retweet_count: tweet.retweetCount,
        reply_count: tweet.replyCount,
        view_count: tweet.viewCount,
        quote_count: tweet.quoteCount,
        engagement_score: null,
        engagement_rank: null,
        created_at: tweet.createdAt,
      };
      saveTweet(dbTweet);
    }

    return {
      success: true,
      data: {
        count: twitterTweets.length,
        tweets: twitterTweets.map((t) => ({
          id: t.id,
          text: t.text,
          likeCount: t.likeCount,
          retweetCount: t.retweetCount,
          createdAt: t.createdAt,
        })),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function handleSavePersonality(
  userName: string,
  analysis: string,
  traits: string[],
  topics: string[],
  tone: string
): Promise<ToolResult> {
  try {
    const user = getUserByUsername(userName);
    if (!user) {
      return {
        success: false,
        error: `User ${userName} not found in database.`,
      };
    }

    const id = savePersonality(user.id, analysis, traits, topics, tone);
    
    return {
      success: true,
      data: { id, userId: user.id },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export const toolDefinitions = [
  {
    name: "get_user_info",
    description: "Fetch Twitter user profile information by username. This retrieves and stores the user's profile data including bio, follower count, etc.",
    parameters: {
      type: "object",
      properties: {
        userName: {
          type: "string",
          description: "The Twitter username (without @ symbol)",
        },
      },
      required: ["userName"],
    },
  },
  {
    name: "get_user_tweets",
    description: "Fetch recent tweets from a Twitter user. Must call get_user_info first. Retrieves and stores the user's tweets.",
    parameters: {
      type: "object",
      properties: {
        userName: {
          type: "string",
          description: "The Twitter username (without @ symbol)",
        },
        maxTweets: {
          type: "number",
          description: "Maximum number of tweets to fetch (default: 50)",
        },
      },
      required: ["userName"],
    },
  },
  {
    name: "save_personality",
    description: "Save the extracted personality analysis to the database.",
    parameters: {
      type: "object",
      properties: {
        userName: {
          type: "string",
          description: "The Twitter username",
        },
        analysis: {
          type: "string",
          description: "The full personality analysis text",
        },
        traits: {
          type: "array",
          items: { type: "string" },
          description: "List of personality traits identified",
        },
        topics: {
          type: "array",
          items: { type: "string" },
          description: "List of common topics the user discusses",
        },
        tone: {
          type: "string",
          description: "The overall communication tone (e.g., professional, casual, humorous)",
        },
      },
      required: ["userName", "analysis", "traits", "topics", "tone"],
    },
  },
];

export async function executeTool(
  name: string,
  args: Record<string, unknown>
): Promise<ToolResult> {
  switch (name) {
    case "get_user_info":
      return handleGetUserInfo(args.userName as string);
    case "get_user_tweets":
      return handleGetUserTweets(
        args.userName as string,
        (args.maxTweets as number) || 50
      );
    case "save_personality":
      return handleSavePersonality(
        args.userName as string,
        args.analysis as string,
        args.traits as string[],
        args.topics as string[],
        args.tone as string
      );
    default:
      return { success: false, error: `Unknown tool: ${name}` };
  }
}
