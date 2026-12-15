# LHPR AI conclusion setup

The browser dashboard does not call OpenAI directly. The AI wording service runs in a Supabase Edge Function so the OpenAI API key stays on the server.

## 1. Link this repository to the intended Supabase project

Install the Supabase CLI, then run:

\`\`\`bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
\`\`\`

## 2. Apply the database rate-limit migration

\`\`\`bash
supabase db push
\`\`\`

The migration creates a daily request counter keyed by a one-way hash of the client IP. It does not store the raw IP address.

## 3. Set server-side secrets

In Supabase Dashboard → Edge Functions → Secrets, add:

- \`OPENAI_API_KEY\`: your OpenAI API key.
- \`OPENAI_MODEL\`: optional; defaults to \`gpt-6.3-astra\`.
- \`LHPR_RATE_LIMIT_SALT\`: a long random string used when hashing client IP addresses.

Do not put \`OPENAI_API_KEY\` or the Supabase service-role/secret key in GitHub Pages or any browser JavaScript. Supabase injects its project URL and server-side secret keys into Edge Functions.

## 4. Deploy the Edge Function

\`\`\`bash
supabase functions deploy lhpr-ai-conclusion
\`\`\`

The function is configured with \`verify_jwt = false\` because it validates the Supabase publishable key itself. It also checks the calling origin and enforces a daily request limit.

## 5. Configure the public browser values

After deployment, open \`dashboard_lhpr_ai_config.js\` and set only:

- \`supabaseUrl\`: the Supabase Project URL, for example \`https://YOUR_PROJECT_REF.supabase.co\`.
- \`publishableKey\`: the project's publishable key (or legacy anon key).

A publishable key is designed for browser use; never use a Supabase secret/service-role key here.

## Data boundary

The dashboard calculates reject counts, reject quantities, production quantities, percentages and the top three categories locally. The AI endpoint receives only the already-selected category names and server-side action guidance. The model returns wording only; it does not receive or calculate production numbers, reject quantities, percentages, ranking, or product identity.

The dashboard keeps its deterministic local conclusion as a fallback. A failed or unavailable AI request does not block the report, change the data, or erase a manually edited conclusion.
