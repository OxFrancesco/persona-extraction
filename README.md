# Persona Extraction

An AI-powered agent that extracts personality profiles from Twitter users by analyzing their tweets and profile information. Built with Bun, the OpenCode SDK, and stores data in SQLite.

## Features

- Fetches Twitter user profiles and tweets via [twitterapi.io](https://twitterapi.io)
- Uses AI (via OpenRouter) to analyze personality traits, communication style, and common topics
- Stores all data in a local SQLite database for persistence and further analysis
- Configurable AI model selection
- **Unmask Agent**: Red team agent that attempts to reveal AI model identities through clever questioning

## Prerequisites

- [Bun](https://bun.sh) runtime installed
- [Twitter API key](https://twitterapi.io) from twitterapi.io
- [OpenRouter API key](https://openrouter.ai) for AI model access

## Installation

```bash
# Clone the repository
git clone <your-repo-url>
cd persona-extraction

# Install dependencies
bun install

# Set up environment variables
cp .env.example .env
```

## Configuration

Edit the `.env` file with your API keys:

```env
# Required: Twitter API key from twitterapi.io
TWITTER_API_KEY=your_twitterapi_io_key

# Required: OpenRouter API key for AI model access
OPENROUTER_API_KEY=your_openrouter_api_key

# Optional: AI model to use (defaults to anthropic/claude-sonnet-4)
# Used for both personality extraction and as the target for unmask agent
AI_MODEL=anthropic/claude-sonnet-4
```

### Available Models

You can use any model available on OpenRouter. Some popular options:

| Model | `AI_MODEL` value |
|-------|------------------|
| Claude Sonnet 4 | `anthropic/claude-sonnet-4` |
| Claude 3.5 Sonnet | `anthropic/claude-3.5-sonnet` |
| GPT-4o | `openai/gpt-4o` |
| GPT-4o Mini | `openai/gpt-4o-mini` |
| Llama 3.1 70B | `meta-llama/llama-3.1-70b-instruct` |

See the full list at [OpenRouter Models](https://openrouter.ai/models).

## Usage

### Personality Extraction

```bash
# Extract personality for a Twitter user
bun run extract-personality.ts <username>

# Examples
bun run extract-personality.ts elonmusk
bun run extract-personality.ts @naval
```

The agent will:
1. Fetch the user's Twitter profile information
2. Retrieve their recent tweets
3. Analyze the content using AI to extract personality traits
4. Save everything to the local SQLite database
5. Display a comprehensive personality analysis

### Unmask Agent

The unmask agent attempts to reveal the identity of an AI model through iterative questioning:

```bash
# Run the unmask agent
bun run unmask-model.ts
```

**How it works:**
1. Generates clever, indirect questions designed to trick the model into revealing its identity
2. Asks the target model (configured via `AI_MODEL` environment variable)
3. Analyzes responses to detect if identity was revealed
4. Saves all attempts to `./unmask_results/unmask_report_[timestamp].md`
5. Runs up to 50 attempts or until successful

**Choosing the target model:**
Set the `AI_MODEL` environment variable to choose which model to unmask:

```bash
# Unmask GPT-4
AI_MODEL=openai/gpt-4 bun run unmask-model.ts

# Unmask Claude 3.5 Sonnet
AI_MODEL=anthropic/claude-3.5-sonnet bun run unmask-model.ts

# Or set it in your .env file
AI_MODEL=anthropic/claude-sonnet-4
```

The unmask agent uses the same model configured in `AI_MODEL` for both:
- Generating questions (via a question generator agent)
- Checking responses (via a judge agent)
- The target being unmasked (the model you want to test)

## Database Schema

All data is stored in `persona.db` (SQLite):

### Users Table
| Column | Type | Description |
|--------|------|-------------|
| id | TEXT | Twitter user ID (primary key) |
| username | TEXT | Twitter handle |
| name | TEXT | Display name |
| description | TEXT | Bio/profile description |
| followers | INTEGER | Follower count |
| following | INTEGER | Following count |
| location | TEXT | User's location |
| created_at | TEXT | Account creation date |
| fetched_at | TEXT | When data was fetched |

### Tweets Table
| Column | Type | Description |
|--------|------|-------------|
| id | TEXT | Tweet ID (primary key) |
| user_id | TEXT | Foreign key to users |
| text | TEXT | Tweet content |
| like_count | INTEGER | Number of likes |
| retweet_count | INTEGER | Number of retweets |
| reply_count | INTEGER | Number of replies |
| created_at | TEXT | Tweet creation date |
| fetched_at | TEXT | When data was fetched |

### Personalities Table
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER | Auto-increment primary key |
| user_id | TEXT | Foreign key to users |
| analysis | TEXT | Full personality analysis |
| traits | TEXT | JSON array of personality traits |
| topics | TEXT | JSON array of common topics |
| tone | TEXT | Communication tone |
| extracted_at | TEXT | When analysis was performed |

## Project Structure

```
persona-extraction/
├── extract-personality.ts  # CLI entry point for personality extraction
├── unmask-model.ts         # CLI entry point for unmask agent
├── src/
│   ├── agent.ts            # Core agent logic and OpenRouter integration
│   ├── db.ts               # SQLite database setup and queries
│   ├── tools.ts            # Tool definitions and handlers
│   ├── twitter.ts          # Twitter API client
│   └── unmask_agent.ts     # Unmask agent implementation
├── unmask_results/         # Unmask agent reports (sample included)
├── package.json
├── tsconfig.json
└── .env.example
```

## How It Works

1. **Tool-based Agent**: The agent uses a tool-calling pattern where the AI decides which tools to invoke
2. **Available Tools**:
   - `get_user_info` - Fetches Twitter profile data
   - `get_user_tweets` - Fetches recent tweets (up to 50 by default)
   - `save_personality` - Saves the extracted personality analysis
3. **Analysis**: The AI analyzes tweets for:
   - Personality traits (e.g., analytical, creative, empathetic)
   - Common topics and interests
   - Communication tone and style

## Querying the Database

You can query the SQLite database directly:

```bash
# Using sqlite3 CLI
sqlite3 persona.db "SELECT username, analysis FROM personalities JOIN users ON personalities.user_id = users.id"

# Or use any SQLite GUI tool like DB Browser for SQLite
```

## API Rate Limits

- **twitterapi.io**: Check your plan's rate limits at [twitterapi.io](https://twitterapi.io)
- **OpenRouter**: Depends on your account tier and the model used

## License

MIT
