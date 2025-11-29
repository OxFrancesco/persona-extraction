const TWITTER_API_BASE = "https://api.twitterapi.io/twitter";

function getApiKey(): string {
  const key = process.env.TWITTER_API_KEY;
  if (!key) {
    throw new Error("TWITTER_API_KEY environment variable is not set");
  }
  return key;
}

export interface TwitterUser {
  type: string;
  userName: string;
  url: string;
  id: string;
  name: string;
  isBlueVerified: boolean;
  profilePicture: string;
  coverPicture: string;
  description: string;
  location: string;
  followers: number;
  following: number;
  createdAt: string;
  statusesCount: number;
}

export interface TwitterTweet {
  type: string;
  id: string;
  url: string;
  text: string;
  retweetCount: number;
  replyCount: number;
  likeCount: number;
  quoteCount: number;
  viewCount: number;
  createdAt: string;
  lang: string;
  isReply: boolean;
  author: TwitterUser;
}

export interface UserInfoResponse {
  data: TwitterUser;
  status: "success" | "error";
  msg: string;
}

export interface UserTweetsResponse {
  tweets: TwitterTweet[];
  has_next_page: boolean;
  next_cursor: string;
  status: "success" | "error";
  message: string;
}

export async function getUserInfo(userName: string): Promise<TwitterUser> {
  const response = await fetch(
    `${TWITTER_API_BASE}/user/info?userName=${encodeURIComponent(userName)}`,
    {
      headers: {
        "X-API-Key": getApiKey(),
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch user info: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as UserInfoResponse;
  if (data.status === "error") {
    throw new Error(`Twitter API error: ${data.msg}`);
  }

  return data.data;
}

export async function getUserTweets(
  userName: string,
  cursor?: string,
  includeReplies = false
): Promise<UserTweetsResponse> {
  const params = new URLSearchParams({
    userName,
    includeReplies: String(includeReplies),
  });
  if (cursor) {
    params.set("cursor", cursor);
  }

  const url = `${TWITTER_API_BASE}/user/last_tweets?${params}`;
  console.log(`[TWITTER_API] Requesting: ${url}`);
  
  const response = await fetch(url, {
    headers: {
      "X-API-Key": getApiKey(),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    console.log(`[TWITTER_API] Error response:`, text);
    throw new Error(`Failed to fetch user tweets: ${response.status} ${response.statusText}`);
  }

  const data = await response.json() as Record<string, unknown>;
  
  if (data.status === "error") {
    throw new Error(`Twitter API error: ${(data.msg || data.message) as string}`);
  }

  // API returns tweets in "data" field as an object with tweets array, or directly as array
  let tweets: TwitterTweet[] = [];
  if (Array.isArray(data.tweets)) {
    tweets = data.tweets as TwitterTweet[];
  } else if (Array.isArray(data.data)) {
    tweets = data.data as TwitterTweet[];
  } else if (data.data && typeof data.data === "object") {
    const dataObj = data.data as Record<string, unknown>;
    // data.data might be an object with tweets inside
    if (Array.isArray(dataObj.tweets)) {
      tweets = dataObj.tweets as TwitterTweet[];
    } else {
      // Check all keys in data.data for arrays
      for (const key of Object.keys(dataObj)) {
        const val = dataObj[key];
        if (Array.isArray(val) && val.length > 0 && (val[0] as Record<string, unknown>)?.text) {
          tweets = val as TwitterTweet[];
          break;
        }
      }
    }
  }
  
  console.log(`[TWITTER_API] Found ${tweets.length} tweets`);
  
  return {
    tweets,
    has_next_page: (data.has_next_page as boolean) ?? false,
    next_cursor: (data.next_cursor as string) ?? "",
    status: data.status as "success" | "error",
    message: ((data.msg || data.message) as string) || "",
  };
}

export async function getAllUserTweets(
  userName: string,
  maxTweets = 100,
  includeReplies = false
): Promise<TwitterTweet[]> {
  const tweets: TwitterTweet[] = [];
  let cursor: string | undefined;

  while (tweets.length < maxTweets) {
    const response = await getUserTweets(userName, cursor, includeReplies);
    tweets.push(...response.tweets);

    if (!response.has_next_page || !response.next_cursor) {
      break;
    }
    cursor = response.next_cursor;
  }

  return tweets.slice(0, maxTweets);
}

export function calculateEngagementScore(tweet: TwitterTweet): number {
  const likes = tweet.likeCount || 0;
  const retweets = tweet.retweetCount || 0;
  const replies = tweet.replyCount || 0;
  const quotes = tweet.quoteCount || 0;
  const views = tweet.viewCount || 1;
  
  const totalEngagement = likes + (retweets * 2) + (replies * 1.5) + (quotes * 2.5);
  const engagementRate = (totalEngagement / views) * 100;
  
  return totalEngagement + (engagementRate * 10);
}

export interface TweetWithEngagement extends TwitterTweet {
  engagementScore: number;
  engagementRank: "high" | "medium" | "low";
}

export function rankTweetsByEngagement(tweets: TwitterTweet[]): TweetWithEngagement[] {
  if (!tweets || tweets.length === 0) {
    return [];
  }
  
  const tweetsWithScores = tweets.map(tweet => ({
    ...tweet,
    engagementScore: calculateEngagementScore(tweet),
    engagementRank: "medium" as const,
  }));
  
  tweetsWithScores.sort((a, b) => b.engagementScore - a.engagementScore);
  
  const total = tweetsWithScores.length;
  const highThreshold = Math.floor(total * 0.2);
  const lowThreshold = Math.floor(total * 0.6);
  
  return tweetsWithScores.map((tweet, index) => ({
    ...tweet,
    engagementRank: index < highThreshold ? "high" : index < lowThreshold ? "medium" : "low",
  }));
}

export interface BatchResult {
  tweets: TweetWithEngagement[];
  cursor: string | null;
  hasMore: boolean;
  batchNumber: number;
}

export async function getTweetBatch(
  userName: string,
  batchSize = 50,
  cursor?: string
): Promise<BatchResult> {
  const response = await getUserTweets(userName, cursor, false);
  const rankedTweets = rankTweetsByEngagement(response.tweets);
  
  return {
    tweets: rankedTweets.slice(0, batchSize),
    cursor: response.next_cursor || null,
    hasMore: response.has_next_page,
    batchNumber: 0,
  };
}

export async function* fetchTweetsInBatches(
  userName: string,
  targetCount = 500,
  batchSize = 50
): AsyncGenerator<BatchResult> {
  let cursor: string | undefined;
  let totalFetched = 0;
  let batchNumber = 0;
  
  while (totalFetched < targetCount) {
    console.log(`[TWITTER] Fetching batch ${batchNumber + 1}, cursor: ${cursor ? "..." : "initial"}`);
    const response = await getUserTweets(userName, cursor, false);
    
    console.log(`[TWITTER] Got ${response.tweets?.length ?? 0} tweets, hasMore: ${response.has_next_page}`);
    
    if (!response.tweets || response.tweets.length === 0) {
      console.log(`[TWITTER] No tweets returned, stopping`);
      break;
    }
    
    const rankedTweets = rankTweetsByEngagement(response.tweets);
    
    totalFetched += rankedTweets.length;
    batchNumber++;
    
    yield {
      tweets: rankedTweets,
      cursor: response.next_cursor || null,
      hasMore: response.has_next_page && totalFetched < targetCount,
      batchNumber,
    };
    
    if (!response.has_next_page || !response.next_cursor) {
      break;
    }
    cursor = response.next_cursor;
  }
}
