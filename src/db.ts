import { Database } from "bun:sqlite";

const db = new Database("persona.db");

db.run(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    name TEXT,
    description TEXT,
    followers INTEGER,
    following INTEGER,
    location TEXT,
    created_at TEXT,
    fetched_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS tweets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    text TEXT NOT NULL,
    like_count INTEGER,
    retweet_count INTEGER,
    reply_count INTEGER,
    view_count INTEGER,
    quote_count INTEGER,
    engagement_score REAL,
    engagement_rank TEXT,
    created_at TEXT,
    fetched_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS personalities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    analysis TEXT NOT NULL,
    traits TEXT,
    topics TEXT,
    tone TEXT,
    batch_number INTEGER,
    is_merged INTEGER DEFAULT 0,
    extracted_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  )
`);

export interface User {
  id: string;
  username: string;
  name: string | null;
  description: string | null;
  followers: number | null;
  following: number | null;
  location: string | null;
  created_at: string | null;
}

export interface Tweet {
  id: string;
  user_id: string;
  text: string;
  like_count: number | null;
  retweet_count: number | null;
  reply_count: number | null;
  view_count: number | null;
  quote_count: number | null;
  engagement_score: number | null;
  engagement_rank: string | null;
  created_at: string | null;
}

export interface Personality {
  id: number;
  user_id: string;
  analysis: string;
  traits: string | null;
  topics: string | null;
  tone: string | null;
  batch_number: number | null;
  is_merged: number;
  extracted_at: string;
}

export function saveUser(user: User): void {
  db.run(
    `INSERT OR REPLACE INTO users (id, username, name, description, followers, following, location, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [user.id, user.username, user.name, user.description, user.followers, user.following, user.location, user.created_at]
  );
}

export function saveTweet(tweet: Tweet): void {
  db.run(
    `INSERT OR REPLACE INTO tweets (id, user_id, text, like_count, retweet_count, reply_count, view_count, quote_count, engagement_score, engagement_rank, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [tweet.id, tweet.user_id, tweet.text, tweet.like_count, tweet.retweet_count, tweet.reply_count, tweet.view_count, tweet.quote_count, tweet.engagement_score, tweet.engagement_rank, tweet.created_at]
  );
}

export function savePersonality(
  userId: string,
  analysis: string,
  traits: string[],
  topics: string[],
  tone: string,
  batchNumber?: number,
  isMerged = false
): number {
  const result = db.run(
    `INSERT INTO personalities (user_id, analysis, traits, topics, tone, batch_number, is_merged)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, analysis, JSON.stringify(traits), JSON.stringify(topics), tone, batchNumber ?? null, isMerged ? 1 : 0]
  );
  return Number(result.lastInsertRowid);
}

export function getBatchPersonalities(userId: string): Personality[] {
  return db.query<Personality, [string]>(
    "SELECT * FROM personalities WHERE user_id = ? AND is_merged = 0 ORDER BY batch_number ASC"
  ).all(userId);
}

export function getMergedPersonality(userId: string): Personality | null {
  return db.query<Personality, [string]>(
    "SELECT * FROM personalities WHERE user_id = ? AND is_merged = 1 ORDER BY extracted_at DESC LIMIT 1"
  ).get(userId);
}

export function getHighEngagementTweets(userId: string, limit = 20): Tweet[] {
  return db.query<Tweet, [string, number]>(
    "SELECT * FROM tweets WHERE user_id = ? ORDER BY engagement_score DESC LIMIT ?"
  ).all(userId, limit);
}

export function getUserByUsername(username: string): User | null {
  return db.query<User, [string]>("SELECT * FROM users WHERE username = ?").get(username);
}

export function getTweetsByUserId(userId: string): Tweet[] {
  return db.query<Tweet, [string]>("SELECT * FROM tweets WHERE user_id = ? ORDER BY created_at DESC").all(userId);
}

export function getPersonalityByUserId(userId: string): Personality | null {
  return db.query<Personality, [string]>(
    "SELECT * FROM personalities WHERE user_id = ? ORDER BY extracted_at DESC LIMIT 1"
  ).get(userId);
}

export { db };
